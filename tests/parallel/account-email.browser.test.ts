import { expect, test } from "../utils/browser-fixtures"
import type { Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { extractId } from "../../shared/utils/records"
import type { TSession } from "../utils/test-sessions"

function apiUrl(page: Page, path: string) {
    return new URL(path, page.url()).toString()
}

test("handles confirmation and password reset links while signed out", async ({ page }) => {
    test.setTimeout(90_000)
    const adminSessionPath = join(process.env.CLASSICFORUM_TEST_DATA_DIRECTORY!, "state", "users", "admin.json")
    const adminToken = (JSON.parse(await readFile(adminSessionPath, "utf8")) as TSession).accessToken

    const suffix = Date.now()
    const username = `ResetFlow${suffix}`
    const email = `resetflow${suffix}@example.invalid`
    const originalPassword = "ResetFlow-original-password"
    const newPassword = "ResetFlow-updated-password"

    const confirmRequests: string[] = []
    page.on("request", (request) => {
        if (new URL(request.url()).pathname === "/api/profile/password/confirm") {
            confirmRequests.push(request.method())
        }
    })

    await page.goto("/feed/home")
    let testPassed = false
    try {
        const registerResponse = await page.request.post(apiUrl(page, "/api/user/register"), {
            headers: { "X-Forwarded-For": `192.0.2.${(suffix % 254) + 1}` },
            data: { username, email, password: originalPassword },
        })
        expect(registerResponse.ok()).toBe(true)
        const originalToken = await registerResponse.text()

        const accountRecordResponse = await page.request.post(apiUrl(page, "/api/developer/database/query"), {
            headers: { Authorization: adminToken },
            data: { query: `SELECT id FROM account WHERE user.name = '${username}';` },
        })
        expect(accountRecordResponse.ok()).toBe(true)
        const [accounts] = await accountRecordResponse.json() as [{ id: string }[]]
        expect(accounts).toHaveLength(1)
        const confirmationId = `accountConfirmation:resetFlow${suffix}`
        const confirmationRecordResponse = await page.request.post(apiUrl(page, "/api/developer/database/query"), {
            headers: { Authorization: adminToken },
            data: { query: `CREATE ONLY ${confirmationId} SET account = ${accounts[0]!.id};` },
        })
        expect(confirmationRecordResponse.ok()).toBe(true)

        await page.goto(`/profile?confirmation=${encodeURIComponent(confirmationId)}`)
        await expect(page).toHaveURL(/\/feed(\/|$)/)
        const confirmedAccountResponse = await page.request.post(apiUrl(page, "/api/developer/database/query"), {
            headers: { Authorization: adminToken },
            data: { query: `SELECT traits FROM user WHERE name = '${username}';` },
        })
        expect(confirmedAccountResponse.ok()).toBe(true)
        const [confirmedUsers] = await confirmedAccountResponse.json() as [{ traits: string[] }[]]
        expect(confirmedUsers[0]!.traits).toContain("confirmed")

        await page.locator("nav").getByText("Login", { exact: true }).click()
        await expect(page.getByRole("heading", { name: "Login" })).toBeVisible()
        const loginDialog = page.getByRole("dialog", { name: "Login", exact: true })
        await loginDialog.getByRole("textbox", { name: "Username", exact: true }).fill(username)
        const passwordInput = loginDialog.getByLabel("Password", { exact: true })
        await passwordInput.fill("incorrect-password")
        const failedLoginRoute = (url: URL) => url.pathname === "/api/profile/login"
        await page.route(failedLoginRoute, async (route) => {
            await route.fulfill({
                status: 401,
                contentType: "application/json",
                body: JSON.stringify({ statusCode: 401, statusMessage: "Failed to authenticate." }),
            })
        })
        for (let attempt = 0; attempt < 3; attempt++) {
            const failedLogin = page.waitForResponse(response =>
                new URL(response.url()).pathname === "/api/profile/login"
                && response.status() === 401,
            )
            await passwordInput.press("Enter")
            expect((await failedLogin).status()).toBe(401)
        }
        await page.unroute(failedLoginRoute)
        await page.getByText("Forget your password?", { exact: true }).click()
        await expect(page.getByRole("heading", { name: "Confirm Password Reset" })).toBeVisible()
        const resetResponsePromise = page.waitForResponse(response =>
            new URL(response.url()).pathname === "/api/profile/password/reset"
            && response.request().method() === "POST",
        )
        await page.getByRole("button", { name: "Yes", exact: true }).click()
        const resetResponse = await resetResponsePromise
        expect(resetResponse.ok()).toBe(true)
        expect(resetResponse.request().postDataJSON()).toEqual({ id: username })
        await expect(page.getByText("If an account exists, you may receive a password reset email.", { exact: true })).toBeVisible()

        const tokenResponse = await page.request.post(apiUrl(page, "/api/developer/database/query"), {
            headers: { Authorization: adminToken },
            data: { query: `SELECT id FROM passwordReset WHERE account.user.name = '${username}';` },
        })
        expect(tokenResponse.ok()).toBe(true)
        const [resets] = await tokenResponse.json() as [{ id: string }[]]
        expect(resets).toHaveLength(1)
        const resetToken = extractId(resets[0]!.id)

        const resetEmailResponse = await page.request.post(apiUrl(page, "/api/profile/password/reset/email"), {
            data: { id: resetToken },
        })
        const resetEmailBody = await resetEmailResponse.json()
        expect(resetEmailResponse.status(), JSON.stringify(resetEmailBody)).toBe(200)
        expect(resetEmailBody).toEqual({ email })

        const invalidResetEmailResponse = await page.request.post(apiUrl(page, "/api/profile/password/reset/email"), {
            data: { id: `${resetToken}-invalid` },
        })
        expect(invalidResetEmailResponse.status()).toBe(400)

        await page.goto(`/profile/reset-password?id=${resetToken}`)
        const form = page.locator(".form")
        await expect(form.getByRole("heading", { name: "Reset Password" })).toBeVisible()
        const emailInput = form.locator("input[type='email']")
        await expect(emailInput).toHaveValue(email)
        await expect(emailInput).toHaveAttribute("readonly", "")
        await expect(emailInput).not.toBeEditable()
        await expect(page.getByRole("link", { name: "Preferences" })).toHaveCount(0)
        await expect(page.getByRole("link", { name: "Account" })).toHaveCount(0)

        await page.getByRole("button", { name: "Cancel" }).click()
        await expect(page).toHaveURL(/\/feed(\/|$)/)
        expect(confirmRequests).toHaveLength(0)

        await page.goto("/profile/account")
        await expect(page.getByRole("heading", { name: /ERR: 404/ })).toBeVisible()

        await page.goto(`/profile/reset-password?id=${resetToken}`)
        await expect(form.locator("input[type='email']")).toHaveValue(email)
        const newPasswordField = form.locator("input#password")
        const confirmationField = form.locator("input#confirmation")
        await expect(newPasswordField).toHaveAccessibleName("New Password")
        await expect(confirmationField).toHaveAccessibleName("Confirm Password")
        await newPasswordField.fill(newPassword)
        await confirmationField.fill(newPassword)
        await form.getByRole("button", { name: "Confirm Password" }).click()
        await expect(page).toHaveURL(/\/feed(\/|$)/)
        expect(confirmRequests).toEqual(["POST"])

        const usedResetEmailResponse = await page.request.post(apiUrl(page, "/api/profile/password/reset/email"), {
            data: { id: resetToken },
        })
        expect(usedResetEmailResponse.status()).toBe(409)

        const newLogin = await page.request.get(apiUrl(page, "/api/profile/login"), {
            headers: { Authorization: Buffer.from(`${username}:${newPassword}`).toString("base64") },
        })
        expect(newLogin.ok()).toBe(true)
        const oldLogin = await page.request.get(apiUrl(page, "/api/profile/login"), {
            headers: { Authorization: Buffer.from(`${username}:${originalPassword}`).toString("base64") },
        })
        expect(oldLogin.status()).toBe(401)
        const oldSession = await page.request.get(apiUrl(page, "/api/profile/authenticate"), {
            headers: { Authorization: originalToken },
        })
        expect(oldSession.status()).toBe(401)

        testPassed = true
    }
    finally {
        if (!testPassed) {
            const cleanupResponse = await page.request.post(apiUrl(page, "/api/developer/database/query"), {
                headers: { Authorization: adminToken },
                data: {
                    query: `
                        DELETE accountConfirmation WHERE account.user.name = '${username}';
                        DELETE passwordReset WHERE account.user.name = '${username}';
                        DELETE session WHERE account.user.name = '${username}';
                        DELETE account WHERE user.name = '${username}';
                        DELETE userSettings WHERE user.name = '${username}';
                        DELETE user WHERE name = '${username}';
                    `,
                },
            })
            expect(cleanupResponse.ok()).toBe(true)
        }
    }
})
