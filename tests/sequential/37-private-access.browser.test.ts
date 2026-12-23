import type { Page } from "@playwright/test"
import type { AppSettings } from "../../shared/types"
import { extractId } from "../../shared/utils/records"
import { expect, seedBrowserProfiles, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

async function updateSettings(page: Page, apiUrl: (path: string) => string, token: string, settings: AppSettings) {
    const url = apiUrl(`/api/admin/settings/${extractId(settings.id)}/update`)
    const response = await page.request.post(url, {
        headers: { Authorization: token },
        data: settings,
    })
    expect(response.ok()).toBe(true)
}

async function readSettings(page: Page, apiUrl: (path: string) => string): Promise<AppSettings> {
    const response = await page.request.get(apiUrl("/api/settings/default"))
    expect(response.ok()).toBe(true)
    return await response.json() as AppSettings
}

test("keeps request-access onboarding public while the site is private", async ({
    authenticatedPage,
    authenticatedSession,
    apiUrl,
    browser,
    baseURL,
    databaseQuery,
}) => {
    const token = authenticatedSession.accessToken
    const originalSettings = await readSettings(authenticatedPage, apiUrl)
    const requestSettings: AppSettings = {
        ...originalSettings,
        admin: {
            ...originalSettings.admin,
            access: { ...originalSettings.admin.access, private: true },
            registration: { ...originalSettings.admin.registration, mode: "request" },
        },
    }
    const email = `private-${uniqueTestId()}@example.invalid`
    const guestContext = await browser.newContext({ baseURL })
    const guestPage = await guestContext.newPage()
    let requestAttempted = false

    try {
        await updateSettings(authenticatedPage, apiUrl, token, requestSettings)

        await guestPage.goto("/feed/home")
        await expect(guestPage).toHaveURL(/\/access\?returnTo=/)
        expect(new URL(guestPage.url()).searchParams.get("returnTo")).toBe("/feed/home")
        const accessLogin = guestPage.locator("article").getByRole("button", { name: "Login", exact: true })
        await accessLogin.click()
        const loginDialog = guestPage.getByRole("dialog", { name: "Login", exact: true })
        await expect(loginDialog).toBeVisible()
        await loginDialog.getByRole("button", { name: "Cancel" }).click()

        await guestPage.getByRole("link", { name: "Request access" }).click()
        await expect(guestPage).toHaveURL(/\/register\?returnTo=/)
        expect(new URL(guestPage.url()).searchParams.get("returnTo")).toBe("/feed/home")
        await expect(guestPage.getByRole("heading", { name: "Request an Invitation" })).toBeVisible()
        await guestPage.waitForLoadState("networkidle")
        const emailField = guestPage.getByRole("textbox", { name: "Email" })
        const submitButton = guestPage.locator("form").getByRole("button", { name: /Submit/ })
        await expect(guestPage.locator("form")).toHaveJSProperty("noValidate", true)
        await expect(submitButton).toHaveAttribute("type", "button")
        await emailField.fill("invalid-email")
        await expect(guestPage.locator(".field.invalid")).toContainText("Email")
        await submitButton.click()
        await expect(guestPage.getByText("Invalid email.", { exact: true })).toBeVisible()
        await emailField.fill(email)
        await expect(guestPage.locator(".field.invalid")).toHaveCount(0)
        await guestPage.getByRole("textbox", { name: "Message" }).fill("I would like to join this private community.")
        const isRequest = (url: string, method: string) =>
            new URL(url).pathname === "/api/registration/request" && method === "POST"
        let requestSucceeded: boolean | undefined
        guestPage.on("request", (request) => {
            if (isRequest(request.url(), request.method())) requestAttempted = true
        })
        guestPage.on("response", (response) => {
            if (isRequest(response.url(), response.request().method())) requestSucceeded = response.ok()
        })
        await submitButton.click()
        await expect(guestPage.getByText("Your registration request was submitted.", { exact: true })).toBeVisible()
        await expect.poll(() => requestSucceeded).toBe(true)
        await expect(guestPage.getByRole("heading", { name: "Request Submitted" })).toBeVisible()

        const aboutResponse = await guestPage.goto("/about")
        expect(aboutResponse?.status()).toBe(200)
    }
    finally {
        try {
            if (requestAttempted) {
                const cleanup = await databaseQuery(token, `DELETE registration WHERE email = ${JSON.stringify(email)};`)
                expect(cleanup.ok()).toBe(true)
            }
        }
        finally {
            try {
                await updateSettings(authenticatedPage, apiUrl, token, originalSettings)
            }
            finally {
                await guestContext.close()
            }
        }
    }
})

test("completes invited registration while the site is private", async ({
    authenticatedPage,
    authenticatedSession,
    apiUrl,
    browser,
    baseURL,
    databaseQuery,
}) => {
    const token = authenticatedSession.accessToken
    const originalSettings = await readSettings(authenticatedPage, apiUrl)
    const privateSettings: AppSettings = {
        ...originalSettings,
        admin: {
            ...originalSettings.admin,
            access: { ...originalSettings.admin.access, private: true },
            registration: { ...originalSettings.admin.registration, mode: "invite" },
        },
    }
    const suffix = uniqueTestId(12)
    const code = uniqueTestId()
    const registrationId = `registration:${code}`
    const email = `private-invite-${suffix}@example.invalid`
    const username = `PrivateInvite${suffix}`
    const password = "Private-access-browser-test-password"
    const guestContext = await browser.newContext({ baseURL })
    const guestPage = await guestContext.newPage()
    let invitationCreated = false
    let accountCreated = false

    try {
        await updateSettings(authenticatedPage, apiUrl, token, privateSettings)
        const invitation = await databaseQuery(token, `
            CREATE ${registrationId} SET
                email = ${JSON.stringify(email)},
                status = "invited",
                invitedAt = time::now(),
                expiresAfter = type::duration("30d");
        `)
        expect(invitation.ok()).toBe(true)
        invitationCreated = true

        await guestPage.goto("/feed/home")
        await expect(guestPage).toHaveURL(/\/access\?returnTo=/)
        expect(new URL(guestPage.url()).searchParams.get("returnTo")).toBe("/feed/home")

        await guestPage.goto(`/register?registration=${code}&returnTo=%2Ffeed%2Fhome`)
        await expect(guestPage.getByRole("heading", { name: "Register" })).toBeVisible()
        await expect(guestPage.getByRole("textbox", { name: "Email" })).toHaveValue(email)
        await expect(guestPage.getByRole("textbox", { name: "Email" })).toHaveAttribute("readonly", "")
        await guestPage.getByRole("textbox", { name: "Username" }).fill(username)
        const registrationForm = guestPage.locator("article")
        await registrationForm.getByLabel("Password", { exact: true }).fill(password)
        await registrationForm.getByLabel("Confirm Password", { exact: true }).fill(password)

        const registrationResponse = guestPage.waitForResponse(response =>
            new URL(response.url()).pathname === "/api/user/register"
                && response.request().method() === "POST",
        )
        await guestPage.getByRole("button", { name: /Register/ }).click()
        const response = await registrationResponse
        expect(response.ok()).toBe(true)
        accountCreated = true

        await expect(guestPage).toHaveURL(/\/feed\/home$/)
        await expect(guestPage.getByRole("link", { name: "My Profile" })).toBeVisible()
        const cookie = (await guestContext.cookies()).find(item => item.name === "cf_session")
        expect(cookie?.httpOnly).toBe(true)

        const pageResponse = await guestPage.reload()
        expect(pageResponse?.status()).toBe(200)
        await expect(guestPage.getByRole("link", { name: "My Profile" })).toBeVisible()
        expect(await pageResponse?.text()).toContain(username)
    }
    finally {
        try {
            if (invitationCreated || accountCreated) {
                const cleanup = await databaseQuery(token, `
                    DELETE session WHERE account IN (SELECT VALUE id FROM account WHERE email = ${JSON.stringify(email)});
                    DELETE userSettings WHERE user IN (SELECT VALUE user FROM account WHERE email = ${JSON.stringify(email)});
                    DELETE account WHERE email = ${JSON.stringify(email)};
                    DELETE user WHERE name = ${JSON.stringify(username)};
                    DELETE ONLY ${registrationId};
                `)
                expect(cleanup.ok()).toBe(true)
            }
        }
        finally {
            try {
                await updateSettings(authenticatedPage, apiUrl, token, originalSettings)
            }
            finally {
                await guestContext.close()
            }
        }
    }
})

test("signs in from the access page and returns to the requested page", async ({
    authenticatedPage,
    authenticatedSession,
    apiUrl,
    browser,
    baseURL,
    databaseQuery,
}) => {
    const token = authenticatedSession.accessToken
    const originalSettings = await readSettings(authenticatedPage, apiUrl)
    const privateSettings: AppSettings = {
        ...originalSettings,
        admin: {
            ...originalSettings.admin,
            access: { ...originalSettings.admin.access, private: true },
            registration: { ...originalSettings.admin.registration, mode: "public" },
        },
    }
    const suffix = uniqueTestId(10)
    const email = `private-login-${suffix}@example.invalid`
    const username = `PrivateLogin${suffix}`
    const password = "Private-access-browser-test-password"
    const guestContext = await browser.newContext({ baseURL })
    const guestPage = await guestContext.newPage()
    let accountCreated = false

    try {
        await updateSettings(authenticatedPage, apiUrl, token, privateSettings)
        const registration = await authenticatedPage.request.post(apiUrl("/api/user/register"), {
            data: { email, username, password },
        })
        expect(registration.status()).toBe(200)
        accountCreated = true

        await seedBrowserProfiles(guestPage, [authenticatedSession])
        await guestPage.goto("/feed/home")
        await expect(guestPage).toHaveURL(/\/access\?returnTo=/)
        expect(new URL(guestPage.url()).searchParams.get("returnTo")).toBe("/feed/home")
        const accessLogin = guestPage.locator("article").getByRole("button", { name: "Login", exact: true })
        await accessLogin.click()
        const profileDialog = guestPage.getByRole("dialog", { name: "Profiles", exact: true })
        await expect(profileDialog.getByRole("button", { name: authenticatedSession.user.name, exact: true })).toBeVisible()
        await profileDialog.getByRole("button", { name: "New Login" }).click()
        const loginDialog = guestPage.getByRole("dialog", { name: "Login", exact: true })
        await expect(loginDialog).toBeVisible()
        await loginDialog.getByRole("textbox", { name: "Username", exact: true }).fill(username)
        await loginDialog.getByLabel("Password", { exact: true }).fill(password)
        await loginDialog.getByRole("button", { name: "Login", exact: true }).click()

        await expect(guestPage).toHaveURL(/\/feed\/home$/)
        await expect(guestPage.getByRole("link", { name: "My Profile" })).toBeVisible()
    }
    finally {
        try {
            if (accountCreated) {
                const cleanup = await databaseQuery(token, `
                    DELETE session WHERE account IN (SELECT VALUE id FROM account WHERE email = ${JSON.stringify(email)});
                    DELETE userSettings WHERE user IN (SELECT VALUE user FROM account WHERE email = ${JSON.stringify(email)});
                    DELETE account WHERE email = ${JSON.stringify(email)};
                    DELETE user WHERE name = ${JSON.stringify(username)};
                `)
                expect(cleanup.ok()).toBe(true)
            }
        }
        finally {
            try {
                await updateSettings(authenticatedPage, apiUrl, token, originalSettings)
            }
            finally {
                await guestContext.close()
            }
        }
    }
})

test("synchronizes profile changes across open tabs", async ({
    authenticatedPage,
    authenticatedSession,
    exampleServer,
}) => {
    const otherProfile = exampleServer.users.postAuthor
    await seedBrowserProfiles(authenticatedPage, [authenticatedSession, otherProfile])
    await authenticatedPage.goto("/feed/home")
    const activeProfile = authenticatedPage.getByRole("link", { name: "My Profile", exact: true })
    await expect(activeProfile).toHaveText(authenticatedSession.user.name)

    const otherPage = await authenticatedPage.context().newPage()
    try {
        await otherPage.goto("/feed/home")
        const otherTabProfile = otherPage.getByRole("link", { name: "My Profile", exact: true })
        await expect(otherTabProfile).toHaveText(authenticatedSession.user.name)

        await activeProfile.click({ button: "right" })
        const profiles = authenticatedPage.getByRole("dialog", { name: "Profiles", exact: true })
        await profiles.getByRole("button", { name: otherProfile.user.name, exact: true }).click()
        await expect(activeProfile).toHaveText(otherProfile.user.name)
        await expect(otherTabProfile).toHaveText(otherProfile.user.name)

        const [logout] = await Promise.all([
            authenticatedPage.waitForResponse(response =>
                new URL(response.url()).pathname === "/api/profile/logout" && response.request().method() === "POST",
            ),
            authenticatedPage.getByRole("button", { name: "Logout", exact: true }).click({ button: "right" }),
        ])
        expect(logout.ok()).toBe(true)
        const login = otherPage.getByRole("button", { name: "Login", exact: true })
        await expect(login).toBeVisible()
        await expect(otherTabProfile).toHaveCount(0)
        await otherPage.reload()
        await expect(login).toBeVisible()
        await expect(otherTabProfile).toHaveCount(0)
    }
    finally {
        await otherPage.close()
    }
})
