import { randomUUID } from "node:crypto"
import { expect, readAdminSession, seedBrowserSession, test } from "../utils/browser-fixtures"
import type { AppSettings, UserSettings } from "../../shared/types"
import { extractId } from "../../shared/utils/records"
import { uniqueTestId } from "../utils/test-data"

async function setHintDuration(page: Page, duration: number) {
    await page.route(url => new URL(url).pathname === "/api/profile/settings", async (route) => {
        if (route.request().method() !== "GET") {
            await route.continue()
            return
        }

        const response = await route.fetch()
        const settings = await response.json() as UserSettings
        settings.ui.hintDuration = duration
        await route.fulfill({ response, json: settings })
    })
}

test.describe("rate-limited actions", () => {
    test("keeps a profile username cooldown response as a warning", async ({ authenticatedPage }) => {
        const message = "You must wait before changing your username again."
        const requestId = `profile-cooldown-${uniqueTestId()}`

        await authenticatedPage.route("**/api/profile/update", route => route.fulfill({
            status: 409,
            contentType: "application/json",
            headers: { "x-request-id": requestId },
            body: JSON.stringify({ statusCode: 409, statusMessage: message }),
        }))

        await authenticatedPage.goto("/profile/account")
        const updateButton = authenticatedPage.locator("button.success:has(i.fa-floppy-disk)")
        await expect(updateButton).toHaveAccessibleName("Update")
        await updateButton.click()

        await expect(authenticatedPage.locator(".hint.warning")).toContainText(message)
        await expect(authenticatedPage.locator(".hint.danger")).toHaveCount(0)
    })

    test("keeps a rate-limited thread reply retryable as a warning", async ({ authenticatedPage: page, authenticatedSession, exampleServer, apiUrl }) => {
        const message = "Please wait before replying again."
        let attempts = 0
        const threadAuthor = exampleServer.users.threadAuthor
        const threadContent = `Retryable thread reply ${randomUUID()}`
        let threadId: string | undefined
        let originalSettings: AppSettings | undefined

        try {
            const settingsResponse = await page.request.get(apiUrl("/api/settings/default"), {
                headers: { Authorization: authenticatedSession.accessToken },
            })
            if (!settingsResponse.ok()) throw new Error(await settingsResponse.text())
            originalSettings = await settingsResponse.json() as AppSettings
            const settingsId = extractId(originalSettings.id)
            if (!settingsId) throw new Error("App settings record has no ID.")
            const enableThreadsResponse = await page.request.post(apiUrl(`/api/admin/settings/${settingsId}/update`), {
                headers: { Authorization: authenticatedSession.accessToken },
                data: {
                    ...originalSettings,
                    threads: { ...originalSettings.threads, enabled: true },
                },
            })
            if (!enableThreadsResponse.ok()) throw new Error(await enableThreadsResponse.text())

            const threadResponse = await page.request.post(apiUrl("/api/thread/add"), {
                headers: { Authorization: threadAuthor.accessToken },
                data: {
                    content: threadContent,
                    topics: [],
                    images: [],
                },
            })
            if (!threadResponse.ok()) {
                throw new Error(`Failed to create a disposable error-handling thread (${threadResponse.status()}): ${await threadResponse.text()}`)
            }
            threadId = extractId(await threadResponse.text())

            await page.route(/\/api\/thread\/[^/]+\/reply$/, async route => {
                attempts += 1
                await route.fulfill({
                    status: 429,
                    contentType: "application/json",
                    body: JSON.stringify({ statusCode: 429, statusMessage: message }),
                })
            })

            await page.goto(`/thread/${threadId}`)
            const threadDetail = page.locator(".thread-detail")
            await expect(threadDetail.getByText(threadContent, { exact: true })).toBeVisible()
            const replyAction = threadDetail.locator("button:has(.fa-reply-all)")
            await expect(replyAction).toHaveAccessibleName("Reply")
            await replyAction.click()

            const composer = threadDetail.locator(".reply-composer")
            const content = `Retryable thread reply ${randomUUID()}`
            const textarea = composer.locator("textarea")
            const submit = composer.locator("button.success:has(.fa-solid)")
            await expect(submit).toHaveAccessibleName("Reply")
            await textarea.fill(content)
            await submit.click()

            await expect(page.locator(".hint.warning")).toContainText(message)
            await expect(page.locator(".hint.danger")).toHaveCount(0)
            await expect(textarea).toHaveValue(content)
            await expect(submit).toBeEnabled()
            expect(attempts).toBe(1)
        }
        finally {
            try {
                if (threadId) {
                    const deleteResponse = await page.request.get(apiUrl(`/api/thread/${threadId}/delete`), {
                        headers: { Authorization: threadAuthor.accessToken },
                    })
                    if (!deleteResponse.ok()) {
                        throw new Error(`Failed to remove disposable error-handling thread (${deleteResponse.status()}): ${await deleteResponse.text()}`)
                    }
                }
            }
            finally {
                if (originalSettings) {
                    const settingsId = extractId(originalSettings.id)
                    if (!settingsId) throw new Error("App settings record has no ID.")
                    const restoreResponse = await page.request.post(apiUrl(`/api/admin/settings/${settingsId}/update`), {
                        headers: { Authorization: authenticatedSession.accessToken },
                        data: originalSettings,
                    })
                    if (!restoreResponse.ok()) throw new Error(await restoreResponse.text())
                }
            }
        }
    })
})

test.describe("error hint visibility", () => {
    test("automatically dismisses error hints for non-developers", async ({ page, exampleServer }) => {
        const member = exampleServer.users.sampleUser03
        expect(member.user.roles).not.toContain("developer")
        await seedBrowserSession(page, member)
        await setHintDuration(page, 100)
        await page.route("**/api/profile/update", route => route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ statusCode: 500, statusMessage: "Simulated server failure" }),
        }))

        await page.clock.install()
        await page.goto("/profile/account")
        await page.locator("button.success:has(i.fa-floppy-disk)").click()

        const errorHint = page.locator(".hint.danger")
        await expect(errorHint).toContainText("Simulated server failure")
        await page.clock.fastForward(200)
        await expect(errorHint).toHaveCount(0)
    })

    test("keeps error hints visible for developers", async ({ authenticatedPage: page }) => {
        const adminSession = await readAdminSession()
        expect(adminSession.user.roles).toContain("developer")
        await setHintDuration(page, 100)
        await page.route("**/api/profile/update", route => route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ statusCode: 500, statusMessage: "Simulated server failure" }),
        }))

        await page.clock.install()
        await page.goto("/profile/account")
        await page.locator("button.success:has(i.fa-floppy-disk)").click()

        const errorHint = page.locator(".hint.danger")
        await expect(errorHint).toContainText("Simulated server failure")
        await page.clock.fastForward(200)
        await expect(errorHint).toBeVisible()
    })
})
