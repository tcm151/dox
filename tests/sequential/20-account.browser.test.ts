import { createApiUrl, expect, seedBrowserProfiles, test } from "../utils/browser-fixtures"
import type { APIResponse, Page } from "@playwright/test"
import { extractId } from "../../shared/utils/records"
import type { AppSettings, UserSettings } from "../../shared/types"
import type { UpdateUserSettingsRequest } from "../../shared/types/requests"
import { toUserSettingsUpdate, uniqueTestId } from "../utils/test-data"

const adminName = process.env.CLASSICFORUM_TEST_ADMIN_NAME!
const adminPassword = process.env.CLASSICFORUM_TEST_ADMIN_PASSWORD!

type NotificationFixture = {
    marker: string
    parentId?: string
    replyId?: string
}

function deferred() {
    let release!: () => void
    const promise = new Promise<void>((resolve) => {
        release = resolve
    })
    return { promise, release }
}

async function getUserSettings(page: Page, token: string, baseURL: string): Promise<UserSettings> {
    const response = await page.request.get(createApiUrl(baseURL, "/api/profile/settings"), {
        headers: { Authorization: token },
    })
    expect(response.ok()).toBe(true)
    return await response.json() as UserSettings
}

async function updateUserSettings(page: Page, token: string, settings: UserSettings, baseURL: string): Promise<UserSettings> {
    const response = await page.request.put(createApiUrl(baseURL, "/api/profile/settings/update"), {
        headers: { Authorization: token },
        data: toUserSettingsUpdate(settings),
    })
    expect(response.ok()).toBe(true)
    return await response.json() as UserSettings
}

function waitForSettingsResponse(page: Page, token: string, method: "GET" | "PUT") {
    const path = method === "GET" ? "/api/profile/settings" : "/api/profile/settings/update"
    return page.waitForResponse(response =>
        new URL(response.url()).pathname === path
        && response.request().method() === method
        && response.request().headers()["authorization"] === token,
    )
}

async function switchSavedProfile(page: Page, currentName: string, targetName: string) {
    await page.locator("nav").getByText(currentName, { exact: true }).click({ button: "right" })
    await expect(page.getByRole("heading", { name: "Profiles" })).toBeVisible()
    await page.getByRole("dialog").getByRole("button", { name: targetName, exact: true }).click()
    await expect(page.locator("nav").getByText(targetName, { exact: true })).toBeVisible()
}

async function expectPreferenceView(page: Page, settings: UserSettings) {
    const inApp = page.getByRole("checkbox", { name: "in app notifications", exact: true })
    const email = page.getByRole("checkbox", { name: "email notifications", exact: true })
    if (settings.notifications.inApp) await expect(inApp).toBeChecked()
    else await expect(inApp).not.toBeChecked()
    if (settings.notifications.email) await expect(email).toBeChecked()
    else await expect(email).not.toBeChecked()
}

async function createNotification(
    page: Page,
    recipientToken: string,
    replyToken: string,
    fixture: NotificationFixture,
    baseURL: string,
) {
    const parentResponse = await page.request.post(createApiUrl(baseURL, "/api/thread/add"), {
        headers: { Authorization: recipientToken },
        data: { content: `Account switch parent ${fixture.marker}`, topics: [], images: [] },
    })
    expect(parentResponse.ok()).toBe(true)
    fixture.parentId = extractId(await parentResponse.text())

    const replyResponse = await page.request.post(createApiUrl(baseURL, `/api/thread/${fixture.parentId}/reply`), {
        headers: { Authorization: replyToken },
        data: { content: fixture.marker },
    })
    expect(replyResponse.ok()).toBe(true)
    fixture.replyId = extractId(await replyResponse.text())
}

async function enableThreadPublishing(page: Page, baseURL: string, accessToken: string): Promise<() => Promise<void>> {
    const headers = { Authorization: accessToken }
    const settingsResponse = await page.request.get(createApiUrl(baseURL, "/api/settings/default"), { headers })
    if (!settingsResponse.ok()) throw new Error(await settingsResponse.text())
    const originalSettings = await settingsResponse.json() as AppSettings
    const settingsId = extractId(originalSettings.id)
    if (!settingsId) throw new Error("App settings record has no ID.")

    const updateSettings = async (settings: AppSettings) => {
        const response = await page.request.post(createApiUrl(baseURL, `/api/admin/settings/${settingsId}/update`), {
            headers,
            data: settings,
        })
        if (!response.ok()) throw new Error(await response.text())
    }

    await updateSettings({
        ...originalSettings,
        threads: { ...originalSettings.threads, enabled: true },
    })
    return async () => updateSettings(originalSettings)
}

async function cleanupNotifications(
    databaseQuery: (accessToken: string, query: string) => Promise<APIResponse>,
    accessToken: string,
    fixtures: NotificationFixture[],
) {
    const statements = fixtures.flatMap((fixture) => [
        ...(fixture.replyId
            ? [`DELETE notification WHERE context = thread:${fixture.replyId};`, `DELETE thread:${fixture.replyId};`]
            : []),
        ...(fixture.parentId ? [`DELETE thread:${fixture.parentId};`] : []),
    ])
    if (statements.length === 0) return

    const response = await databaseQuery(accessToken, statements.join("\n"))
    expect(response.ok()).toBe(true)
}

test("admins can configure username changes without disabling other Account fields", async ({ authenticatedPage: page, authenticatedSession, apiUrl }) => {
    const headers = { Authorization: authenticatedSession.accessToken }
    const response = await page.request.get(apiUrl("/api/settings/default"), { headers })
    expect(response.ok()).toBe(true)
    const original = await response.json() as AppSettings
    const settingsPath = "/api/admin/settings/default/update"

    try {
        await page.goto("/admin/settings")
        await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: "Admin", exact: true }).click()
        await page.getByRole("textbox", { name: "username change cooldown", exact: true }).fill("12h")
        const toggle = page.getByRole("checkbox", { name: "allow username changes" })
        await expect(toggle).toBeChecked()
        await page.locator("label.toggle").filter({ has: toggle }).click()
        await expect(toggle).not.toBeChecked()
        const saved = page.waitForResponse(item => new URL(item.url()).pathname === settingsPath && item.request().method() === "POST")
        await page.getByRole("button", { name: "Save", exact: true }).click()
        const updated = await saved
        expect(updated.ok()).toBe(true)
        expect((await updated.json() as AppSettings).admin.accounts.changeCooldown).toBe("12h")

        await page.goto("/profile/account")
        await expect(page.getByRole("textbox", { name: "Username", exact: true })).toBeDisabled()
        await expect(page.getByText("Username changes are disabled on this site.")).toBeVisible()
        await expect(page.getByRole("button", { name: "Update", exact: true })).toBeEnabled()
        await expect(page.locator(".field").filter({ has: page.getByText("Link", { exact: true }) }).getByRole("textbox")).toBeEditable()
    }
    finally {
        const restored = await page.request.post(apiUrl(settingsPath), { headers, data: original })
        expect(restored.ok()).toBe(true)
    }
})

test.describe("profile switching", () => {
    // test("keeps preference responses and saves scoped to the active profile", async ({ authenticatedSession, authenticatedPage: page, exampleServer, baseURL }) => {
    //     test.setTimeout(30_000)
    //     const adminToken = authenticatedSession.accessToken
    //     const adminUser = authenticatedSession.user
    //     const profile = exampleServer.users.threadAuthor
    //     const adminSettings = await getUserSettings(page, adminToken, baseURL)
    //     const originalProfileSettings = await getUserSettings(page, profile.accessToken, baseURL)
    //     const profileSettings = await updateUserSettings(page, profile.accessToken, {
    //         ...originalProfileSettings,
    //         privacy: {
    //             ...originalProfileSettings.privacy,
    //             profile: adminSettings.privacy.profile === "private" ? "members" : "private",
    //         },
    //         notifications: {
    //             inApp: !adminSettings.notifications.inApp,
    //             email: !adminSettings.notifications.email,
    //         },
    //     }, baseURL)
    //     const firstAdminGate = deferred()
    //     const firstProfileGate = deferred()
    //     let adminGate: typeof firstAdminGate | undefined = firstAdminGate
    //     let profileGate: typeof firstProfileGate | undefined = firstProfileGate
    //     let fulfillAdminGate = false
    //     let adminReadsHeld = 0
    //     let profileReadsHeld = 0
    //     let profileSavesHeld = 0
    //     let profileSaveBody: UpdateUserSettingsRequest | undefined
    //     let profileSaveGate: ReturnType<typeof deferred> | undefined
    //     const delayedProfileRefreshGate = deferred()
    //     const delayedProfileSaveGate = deferred()
    //     const delayedLogoutRefreshGate = deferred()
    //     let testError: unknown
    //     let hasTestError = false

    //     try {
    //         await seedBrowserProfiles(page, [authenticatedSession, profile])

    //         await page.route(url => new URL(url).pathname.startsWith("/api/profile/settings"), async (route) => {
    //             const request = route.request()
    //             const token = request.headers()["authorization"]
    //             if (request.method() === "GET" && token === adminToken && adminGate) {
    //                 const gate = adminGate
    //                 adminGate = undefined
    //                 adminReadsHeld++
    //                 await gate.promise
    //                 if (fulfillAdminGate) {
    //                     await route.fulfill({
    //                         status: 200,
    //                         contentType: "application/json",
    //                         body: JSON.stringify(adminSettings),
    //                     })
    //                 }
    //                 else {
    //                     await route.continue()
    //                 }
    //                 return
    //             }
    //             if (request.method() === "GET" && token === profile.accessToken && profileGate) {
    //                 const gate = profileGate
    //                 profileGate = undefined
    //                 profileReadsHeld++
    //                 await gate.promise
    //                 await route.continue()
    //                 return
    //             }
    //             if (request.method() === "PUT" && token === profile.accessToken && profileSaveGate) {
    //                 profileSaveBody = request.postDataJSON() as UpdateUserSettingsRequest
    //                 const gate = profileSaveGate
    //                 profileSaveGate = undefined
    //                 profileSavesHeld++
    //                 await gate.promise
    //                 await route.continue()
    //                 return
    //             }
    //             await route.continue()
    //         })

    //         await page.goto("/profile/preferences")
    //         await expect.poll(() => adminReadsHeld).toBe(1)
    //         await switchSavedProfile(page, adminUser.name, profile.user.name)
    //         await expect.poll(() => profileReadsHeld).toBe(1)

    //         const firstAdminResponse = waitForSettingsResponse(page, adminToken, "GET")
    //         firstAdminGate.release()
    //         expect((await firstAdminResponse).ok()).toBe(true)

    //         const firstProfileResponse = waitForSettingsResponse(page, profile.accessToken, "GET")
    //         firstProfileGate.release()
    //         const profileResponse = await firstProfileResponse
    //         expect(profileResponse.ok()).toBe(true)
    //         expect((await profileResponse.json() as UserSettings).notifications).toEqual(profileSettings.notifications)
    //         await expectPreferenceView(page, profileSettings)

    //         const profileSaveResponse = waitForSettingsResponse(page, profile.accessToken, "PUT")
    //         await page.getByRole("button", { name: "Save" }).click()
    //         expect((await profileSaveResponse).ok()).toBe(true)
    //         expect((await getUserSettings(page, adminToken, baseURL)).privacy.profile).toBe(adminSettings.privacy.profile)
    //         expect((await getUserSettings(page, profile.accessToken, baseURL)).privacy.profile).toBe(profileSettings.privacy.profile)

    //         profileGate = delayedProfileRefreshGate
    //         await page.getByRole("button", { name: "Cancel" }).click()
    //         await expect.poll(() => profileReadsHeld).toBe(2)
    //         await switchSavedProfile(page, profile.user.name, adminUser.name)
    //         await expectPreferenceView(page, adminSettings)
    //         const delayedProfileResponse = waitForSettingsResponse(page, profile.accessToken, "GET")
    //         delayedProfileRefreshGate.release()
    //         expect((await delayedProfileResponse).ok()).toBe(true)
    //         await expectPreferenceView(page, adminSettings)

    //         await switchSavedProfile(page, adminUser.name, profile.user.name)
    //         await expectPreferenceView(page, profileSettings)
    //         profileSaveGate = delayedProfileSaveGate
    //         const inApp = page.getByRole("checkbox", { name: "in app notifications", exact: true })
    //         if (profileSettings.notifications.inApp) await inApp.uncheck()
    //         else await inApp.check()
    //         if (profileSettings.notifications.inApp) await expect(inApp).not.toBeChecked()
    //         else await expect(inApp).toBeChecked()
    //         const profileSaveInFlight = waitForSettingsResponse(page, profile.accessToken, "PUT")
    //         await page.getByRole("button", { name: "Save" }).click()
    //         await expect.poll(() => profileSavesHeld).toBe(1)
    //         await switchSavedProfile(page, profile.user.name, adminUser.name)
    //         await expectPreferenceView(page, adminSettings)
    //         delayedProfileSaveGate.release()
    //         expect((await profileSaveInFlight).ok()).toBe(true)
    //         await expectPreferenceView(page, adminSettings)
    //         expect(profileSaveBody?.notifications.inApp).toBe(!profileSettings.notifications.inApp)

    //         const savedProfileSettings = await getUserSettings(page, profile.accessToken, baseURL)
    //         expect(savedProfileSettings.notifications.inApp).toBe(!profileSettings.notifications.inApp)
    //         expect((await getUserSettings(page, adminToken, baseURL)).privacy.profile).toBe(adminSettings.privacy.profile)

    //         adminGate = delayedLogoutRefreshGate
    //         fulfillAdminGate = true
    //         await page.getByRole("button", { name: "Cancel" }).click()
    //         await expect.poll(() => adminReadsHeld).toBe(2)
    //         await page.locator("nav button[title='Logout']").dispatchEvent("contextmenu", { button: 2 })
    //         await expect(page.locator("nav").getByText("Login", { exact: true })).toBeVisible()
    //         const lateLogoutResponse = waitForSettingsResponse(page, adminToken, "GET")
    //         delayedLogoutRefreshGate.release()
    //         expect((await lateLogoutResponse).ok()).toBe(true)

    //         await page.locator("nav").getByText("Login", { exact: true }).click()
    //         await expect(page.getByRole("heading", { name: "Profiles" })).toBeVisible()
    //         const profileSettingsResponse = waitForSettingsResponse(page, profile.accessToken, "GET")
    //         await page.getByRole("dialog").getByRole("button", { name: profile.user.name, exact: true }).click()
    //         await expect(page.locator("nav").getByText(profile.user.name, { exact: true })).toBeVisible()
    //         const profileSettingsResult = await profileSettingsResponse
    //         expect(profileSettingsResult.ok()).toBe(true)
    //         expect((await profileSettingsResult.json() as UserSettings).privacy.profile).toBe(savedProfileSettings.privacy.profile)
    //         await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("tokens") ?? "{}").access)).toBe(profile.accessToken)
    //         await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem("user") ?? "{}").id)).toBe(profile.user.id)
    //         await page.locator("nav").getByText(profile.user.name, { exact: true }).click()
    //         await expect(page).toHaveURL(/\/user\/[^/]+$/)
    //         await expect(page.getByRole("heading", { name: profile.user.name, exact: true })).toBeVisible()
    //         await page.getByRole("button", { name: /Profile/ }).click()
    //         await expect(page).toHaveURL(/\/profile\/account$/)
    //         await page.getByRole("link", { name: /Preferences/ }).click()
    //         await expect(page).toHaveURL(/\/profile\/preferences$/)
    //         await expectPreferenceView(page, savedProfileSettings)
    //     }
    //     catch (error) {
    //         testError = error
    //         hasTestError = true
    //     }
    //     finally {
    //         firstAdminGate.release()
    //         firstProfileGate.release()
    //         delayedProfileRefreshGate.release()
    //         delayedProfileSaveGate.release()
    //         delayedLogoutRefreshGate.release()
    //         try {
    //             await updateUserSettings(page, profile.accessToken, originalProfileSettings, baseURL)
    //         }
    //         catch (cleanupError) {
    //             if (!hasTestError) throw cleanupError
    //             console.error("Failed to restore profile settings after the account-switch test failed.", cleanupError)
    //         }
    //     }
    //     if (hasTestError) throw testError
    // })

    test("switches to a saved profile without reloading or changing the route", async ({ page, exampleServer }) => {
        const profile = exampleServer.users.threadAuthor

        await seedBrowserProfiles(page, [profile])
        await page.addInitScript(() => {
            const documentLoads = Number(sessionStorage.getItem("test-document-loads") ?? "0")
            sessionStorage.setItem("test-document-loads", String(documentLoads + 1))
        })
        await page.goto("/feed/home")

        await page.locator("nav").getByText("Login", { exact: true }).click()
        await expect(page.getByRole("heading", { name: "Profiles" })).toBeVisible()
        await page.getByText("New Login", { exact: true }).click()
        const loginDialog = page.getByRole("dialog", { name: "Login", exact: true })
        await loginDialog.getByRole("textbox", { name: "Username", exact: true }).fill(adminName)
        await loginDialog.getByLabel("Password", { exact: true }).fill(adminPassword)
        await loginDialog.getByRole("button", { name: "Login", exact: true }).click()
        await expect(page.locator("nav").getByText(adminName, { exact: true })).toBeVisible()
        await page.evaluate(() => sessionStorage.setItem("test-document-loads", "0"))
        await page.goto("/feed/home")
        await expect(page.getByText("Browser suite sample post", { exact: true })).toBeVisible()

        await page.locator("nav").getByRole("link", { name: /^My Profile/ }).click({ button: "right" })
        await expect(page.getByRole("heading", { name: "Profiles" })).toBeVisible()
        await page.getByRole("dialog").getByRole("button", { name: profile.user.name }).click()
        await expect(page.locator("nav").getByText(profile.user.name, { exact: true })).toBeVisible()
        await expect(page.getByText("Browser suite sample post", { exact: true })).toBeVisible()
        await expect(page.getByText("Browser suite sample post", { exact: true })).toBeVisible()
        await expect(page).toHaveURL(/\/feed\/home$/)
        await expect.poll(() => page.evaluate(() => sessionStorage.getItem("test-document-loads"))).toBe("1")
    })

})
test.describe("inbox notifications", () => {
    test("refreshes inbox data when switching accounts", async ({ authenticatedSession, authenticatedPage: page, exampleServer, baseURL, databaseQuery }) => {
        const adminToken = authenticatedSession.accessToken
        const profile = exampleServer.users.threadAuthor
        const replyAuthor = exampleServer.users.commentAuthor
        const suffix = uniqueTestId(12)
        const adminNotification = { marker: `Account switch admin ${suffix}` }
        const profileNotification = { marker: `Account switch profile ${suffix}` }
        const fixtures = [adminNotification, profileNotification]
        let restoreSettings: () => Promise<void> = async () => {}

        try {
            restoreSettings = await enableThreadPublishing(page, baseURL, adminToken)
            await createNotification(page, adminToken, replyAuthor.accessToken, adminNotification, baseURL)
            await createNotification(page, profile.accessToken, replyAuthor.accessToken, profileNotification, baseURL)
            await seedBrowserProfiles(page, [profile])
            await page.addInitScript(() => {
                const documentLoads = Number(sessionStorage.getItem("test-document-loads") ?? "0")
                sessionStorage.setItem("test-document-loads", String(documentLoads + 1))
            })
            await page.goto("/inbox")

            await expect(page.getByText(adminNotification.marker, { exact: false })).toBeVisible()
            await expect(page.getByText(profileNotification.marker, { exact: false })).toHaveCount(0)
            await page.locator("nav").getByRole("link", { name: /My Profile/ }).click({ button: "right" })
            await expect(page.getByRole("heading", { name: "Profiles" })).toBeVisible()
            await page.getByRole("dialog").getByRole("button", { name: profile.user.name }).click()

            await expect(page.locator("nav").getByText(profile.user.name, { exact: true })).toBeVisible()
            await expect(page.getByText(profileNotification.marker, { exact: false })).toBeVisible()
            await expect(page.getByText(adminNotification.marker, { exact: false })).toHaveCount(0)
            await expect(page).toHaveURL(/\/inbox$/)
            await expect.poll(() => page.evaluate(() => sessionStorage.getItem("test-document-loads"))).toBe("1")
        }
        finally {
            try {
                await cleanupNotifications(databaseQuery, adminToken, fixtures)
            }
            finally {
                await restoreSettings()
            }
        }
    })

    test("clears previous inbox data when the account refresh fails", async ({ authenticatedSession, authenticatedPage: page, exampleServer, baseURL, databaseQuery }) => {
        const adminToken = authenticatedSession.accessToken
        const profile = exampleServer.users.threadAuthor
        const replyAuthor = exampleServer.users.commentAuthor
        const suffix = uniqueTestId(12)
        const adminNotification = { marker: `Account switch failed admin ${suffix}` }
        const profileNotification = { marker: `Account switch failed profile ${suffix}` }
        const fixtures = [adminNotification, profileNotification]
        let restoreSettings: () => Promise<void> = async () => {}
        let releaseFailure = () => {}
        let refreshIntercepted = false
        let failedStatus: number | undefined
        const failureGate = new Promise<void>((resolve) => {
            releaseFailure = resolve
        })

        try {
            restoreSettings = await enableThreadPublishing(page, baseURL, adminToken)
            await createNotification(page, adminToken, replyAuthor.accessToken, adminNotification, baseURL)
            await createNotification(page, profile.accessToken, replyAuthor.accessToken, profileNotification, baseURL)
            await seedBrowserProfiles(page, [profile])
            await page.goto("/inbox")
            await expect(page.getByText(adminNotification.marker, { exact: false })).toBeVisible()

            await page.route((url) => url.pathname === "/api/profile/notifications", async (route) => {
                refreshIntercepted = true
                await failureGate
                await route.fulfill({
                    status: 503,
                    contentType: "application/json",
                    body: JSON.stringify({ statusCode: 503, statusMessage: "Simulated inbox refresh failure" }),
                })
                failedStatus = 503
            })
            await page.locator("nav").getByRole("link", { name: /My Profile/ }).click({ button: "right" })
            await expect(page.getByRole("heading", { name: "Profiles" })).toBeVisible()
            await page.getByRole("dialog").getByRole("button", { name: profile.user.name }).click()

            await expect.poll(() => refreshIntercepted).toBe(true)
            await expect(page.getByText(adminNotification.marker, { exact: false })).toHaveCount(0)
            releaseFailure()
            await expect.poll(() => failedStatus).toBe(503)
            await expect(page.getByText(adminNotification.marker, { exact: false })).toHaveCount(0)
            await expect(page.getByText(profileNotification.marker, { exact: false })).toHaveCount(0)
            await expect(page.locator("nav").getByText(profile.user.name, { exact: true })).toBeVisible()
            await expect(page).toHaveURL(/\/inbox$/)
        }
        finally {
            releaseFailure()
            try {
                await cleanupNotifications(databaseQuery, adminToken, fixtures)
            }
            finally {
                await restoreSettings()
            }
        }
    })

    test("renders both inbox empty states", async ({ authenticatedPage: page }) => {
        await page.route(url => url.pathname === "/api/profile/notifications", async (route) => {
            const url = new URL(route.request().url())
            const requestedPageSize = Number(url.searchParams.get("pageSize") ?? 20)
            const pageSize = Math.min(50, Math.max(1, Math.trunc(requestedPageSize || 20)))
            const offset = Number(url.searchParams.get("offset")) || 0
            await route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({ total: 0, items: [], pageSize, offset, more: false }),
            })
        })
        await page.goto("/inbox")

        const empty = page.locator("section.empty-state")
        await expect(empty).toBeVisible()
        await expect(empty).toContainText(/\bunread\b/i)
        const allNotifications = page.waitForResponse(response => {
            const url = new URL(response.url())
            return url.pathname === "/api/profile/notifications" && url.searchParams.get("dismissed") === "true"
        })
        await page.locator("button.all").click()
        expect((await allNotifications).ok()).toBe(true)
        await expect(empty).toBeVisible()
        await expect(empty).not.toContainText(/\bunread\b/i)
    })

    test("loads additional notification pages without replacing existing items", async ({ authenticatedPage: page }) => {
        const suffix = uniqueTestId(12)
        const notifications = Array.from({ length: 21 }, (_, index) => ({
            id: `notification:page${suffix}${index}`,
            recipient: "user:browser",
            context: `thread:page${suffix}${index}`,
            message: `Inbox page ${index + 1} ${suffix}`,
            time: new Date().toISOString(),
            viewed: false,
        }))

        await page.route(url => url.pathname === "/api/profile/notifications", async (route) => {
            const url = new URL(route.request().url())
            const requestedPageSize = Number(url.searchParams.get("pageSize") ?? 20)
            const pageSize = Math.min(50, Math.max(1, Math.trunc(requestedPageSize || 20)))
            const offset = Number(url.searchParams.get("offset")) || 0
            const items = notifications.slice(offset, offset + pageSize)
            await route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({
                    items,
                    pageSize,
                    offset,
                    more: offset + pageSize < notifications.length,
                    total: notifications.length,
                }),
            })
        })
        await page.goto("/inbox")

        const firstItem = page.getByText(`Inbox page 1 ${suffix}`, { exact: false })
        const lastItem = page.getByText(`Inbox page 21 ${suffix}`, { exact: false })
        await expect(firstItem).toBeVisible()
        await expect(lastItem).toBeHidden()
        await page.getByRole("button", { name: "Load More" }).click()
        await expect(firstItem).toBeVisible()
        await expect(lastItem).toBeVisible()
        await expect(page.getByRole("button", { name: "Load More" })).toBeHidden()
    })

    test("dismisses inbox notifications individually and in bulk", async ({ authenticatedPage: page }) => {
        const suffix = uniqueTestId(12)
        const singleMarker = `Browser single dismiss ${suffix}`
        const bulkMarker = `Browser bulk dismiss ${suffix}`
        const notifications = [
            {
                id: `notification:browserSingle${suffix}`,
                recipient: "user:browser",
                context: "thread:browserSingle",
                message: singleMarker,
                time: new Date().toISOString(),
                viewed: false,
            },
            {
                id: `notification:browserBulk${suffix}`,
                recipient: "user:browser",
                context: "thread:browserBulk",
                message: bulkMarker,
                time: new Date().toISOString(),
                viewed: false,
            },
        ]

        await page.route(url => url.pathname.startsWith("/api/profile/notifications"), async (route) => {
            const url = new URL(route.request().url())
            if (url.pathname === "/api/profile/notifications") {
                const showDismissed = url.searchParams.get("dismissed") === "true"
                const visible = notifications.filter(notification => showDismissed || !notification.viewed)
                const requestedPageSize = Number(url.searchParams.get("pageSize") ?? 20)
                const pageSize = Math.min(50, Math.max(1, Math.trunc(requestedPageSize || 20)))
                const offset = Number(url.searchParams.get("offset")) || 0
                await route.fulfill({
                    status: 200,
                    contentType: "application/json",
                    body: JSON.stringify({
                        total: visible.length,
                        items: visible.slice(offset, offset + pageSize),
                        pageSize,
                        offset,
                        more: visible.length > offset + pageSize,
                    }),
                })
                return
            }

            if (url.pathname === "/api/profile/notifications/dismiss") {
                for (const notification of notifications) notification.viewed = true
            }
            else if (url.pathname.endsWith("/dismiss")) {
                const parts = url.pathname.split("/")
                const id = parts[4]
                const notification = notifications.find(item => extractId(item.id) === id)
                if (notification) notification.viewed = true
            }

            await route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify(true),
            })
        })
        await page.goto("/inbox")

        const singleCard = page.locator("section article.box").filter({ hasText: singleMarker })
        await expect(singleCard).toBeVisible()
        await singleCard.getByText("Dismiss", { exact: true }).click()
        await expect(singleCard).toHaveCount(0)

        const showAllButton = page.locator("button.all")
        const showUnreadButton = page.locator("button.unread")

        await showAllButton.click()
        await expect(singleCard).toBeVisible()
        await expect(singleCard.getByText("Dismiss", { exact: true })).toHaveCount(0)
        await showUnreadButton.click()

        await expect(page.getByText(bulkMarker, { exact: false })).toBeVisible()
        await page.getByRole("button", { name: "Dismiss Unread" }).click()
        await expect(page.getByText(singleMarker, { exact: false })).toHaveCount(0)
        await expect(page.getByText(bulkMarker, { exact: false })).toHaveCount(0)
        await expect(page.locator("section.empty-state")).toBeVisible()

        await showAllButton.click()
        await expect(page.getByText(singleMarker, { exact: false })).toBeVisible()
        await expect(page.getByText(bulkMarker, { exact: false })).toBeVisible()
    })

    test("opens a comment notification at its discussion anchor", async ({ authenticatedSession, authenticatedPage: page, exampleServer, apiUrl, databaseQuery }) => {
        const adminToken = authenticatedSession.accessToken
        const suffix = uniqueTestId(12)
        const marker = `Browser comment notification ${suffix}`
        let postId: string | undefined
        let rootCommentId: string | undefined
        let replyId: string | undefined

        try {
            const postResponse = await page.request.post(apiUrl("/api/post/add"), {
                headers: { Authorization: adminToken },
                data: {
                    title: `Comment notification target ${suffix}`,
                    content: "Comment notification browser test.",
                    topics: [],
                    images: [],
                },
            })
            expect(postResponse.ok()).toBe(true)
            const postIdValue = await postResponse.text()
            postId = extractId(postIdValue)

            const rootResponse = await page.request.post(apiUrl("/api/comment/add"), {
                headers: { Authorization: adminToken },
                data: { context: postIdValue, replyTo: postIdValue, content: `Comment root ${suffix}` },
            })
            expect(rootResponse.ok()).toBe(true)
            const rootCommentValue = await rootResponse.text()
            rootCommentId = extractId(rootCommentValue)

            const replyResponse = await page.request.post(apiUrl("/api/comment/add"), {
                headers: { Authorization: exampleServer.users.commentAuthor.accessToken },
                data: { context: postIdValue, replyTo: rootCommentValue, content: marker },
            })
            expect(replyResponse.ok()).toBe(true)
            replyId = extractId(await replyResponse.text())

            await page.goto("/inbox")
            const notification = page.locator("section article.box").filter({ hasText: marker })
            await expect(notification).toBeVisible()
            await notification.getByText("Comment", { exact: true }).click()
            await expect(page).toHaveURL(new RegExp(`/post/${postId}#comment:${encodeURIComponent(replyId)}`))
            await expect(page.getByText(marker, { exact: true })).toBeVisible()
        }
        finally {
            const statements = [
                ...(replyId ? [`DELETE notification WHERE context = comment:${replyId};`, `DELETE comment:${replyId};`] : []),
                ...(rootCommentId ? [`DELETE notification WHERE context = comment:${rootCommentId};`, `DELETE comment:${rootCommentId};`] : []),
                ...(postId ? [`DELETE notification WHERE context = post:${postId};`, `DELETE post:${postId};`] : []),
            ]
            if (statements.length > 0) {
                const response = await databaseQuery(adminToken, statements.join("\n"))
                expect(response.ok()).toBe(true)
            }
        }
    })

})
test("updates registration validation as fields change", async ({ page }) => {
    await page.goto("/register")

    const form = page.locator("article .form")
    const emailInput = form.locator("input#email")
    const usernameInput = form.locator("input#username")
    const passwordInput = form.locator("input#password")
    const confirmationInput = form.locator("input#confirmation")
    const emailField = form.locator(".field:has(input#email)")
    const usernameField = form.locator(".field:has(input#username)")
    const confirmationField = form.locator(".field:has(input#confirmation)")

    await expect(emailInput).toHaveAccessibleName("Email")
    await expect(usernameInput).toHaveAccessibleName("Username")
    await expect(passwordInput).toHaveAccessibleName("Password")
    await expect(confirmationInput).toHaveAccessibleName("Confirm Password")

    await emailInput.fill("not-an-email")
    await expect(emailField).toHaveClass(/invalid/)
    await emailInput.fill("reader@example.invalid")
    await expect(emailField).not.toHaveClass(/invalid/)

    await usernameInput.fill("ab")
    await expect(usernameField).toHaveClass(/invalid/)

    await passwordInput.fill("valid-password")
    await confirmationInput.fill("different-password")
    await expect(confirmationField).toHaveClass(/invalid/)
})
