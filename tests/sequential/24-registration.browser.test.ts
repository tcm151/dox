import type { Page } from "@playwright/test"
import { expect, test } from "../utils/browser-fixtures"
import { extractId } from "../../shared/utils/records"
import type { AppSettings, Registration } from "../../shared/types"

async function updateSettings(page: Page, token: string, settings: AppSettings) {
    const url = new URL(`/api/admin/settings/${extractId(settings.id)}/update`, page.url()).toString()
    const response = await page.request.post(url, {
        headers: { Authorization: token },
        data: settings,
    })
    expect(response.ok()).toBe(true)
}

test("shows registration UI and admin entry points only in restricted modes", async ({ authenticatedPage }) => {
    test.setTimeout(60_000)
    const token = await authenticatedPage.evaluate(() => JSON.parse(localStorage.getItem("tokens") ?? "{}").access as string)
    const settingsResponse = await authenticatedPage.request.get(new URL("/api/settings/default", authenticatedPage.url()).toString())
    expect(settingsResponse.ok()).toBe(true)
    const originalSettings = await settingsResponse.json() as AppSettings
    const requestSettings: AppSettings = {
        ...originalSettings,
        admin: {
            ...originalSettings.admin,
            registration: { ...originalSettings.admin.registration, mode: "request" },
        },
    }
    const publicSettings: AppSettings = {
        ...originalSettings,
        admin: {
            ...originalSettings.admin,
            registration: { ...originalSettings.admin.registration, mode: "public" },
        },
    }

    try {
        await updateSettings(authenticatedPage, token, publicSettings)
        await authenticatedPage.setViewportSize({ width: 390, height: 844 })
        await authenticatedPage.goto("/admin/users")
        await expect(authenticatedPage.getByRole("button", { name: "Registration" })).toHaveCount(0)

        await updateSettings(authenticatedPage, token, requestSettings)
        await authenticatedPage.goto("/register")

        await expect(authenticatedPage.getByRole("heading", { name: "Request an Invitation" })).toBeVisible()
        await expect(authenticatedPage.getByRole("textbox", { name: "Message" })).toBeVisible()

        let invitationEmail: string | undefined = "direct-invitation@example.invalid"
        let validationFailureStatus = 404
        await authenticatedPage.route("**/api/registration/validate", async route => {
            if (invitationEmail) {
                await route.fulfill({ json: { email: invitationEmail } })
            }
            else if (validationFailureStatus !== 404) {
                await route.fulfill({ status: validationFailureStatus, json: { message: "Invitation verification is temporarily unavailable." } })
            }
            else {
                await route.fulfill({ status: 404, json: { statusMessage: "Invitation is invalid or expired." } })
            }
        })
        await authenticatedPage.goto("/register?registration=direct-invitation-token")
        await expect(authenticatedPage.getByRole("heading", { name: "Register" })).toBeVisible()
        await expect(authenticatedPage.getByRole("heading", { name: "Request an Invitation" })).toHaveCount(0)
        const invitationEmailField = authenticatedPage.getByRole("textbox", { name: "Email" })
        await expect(invitationEmailField).toHaveValue("direct-invitation@example.invalid")
        await expect(invitationEmailField).toHaveAttribute("readonly", "")

        invitationEmail = undefined
        await authenticatedPage.goto("/register?registration=invalid-invitation-token")
        await expect(authenticatedPage.getByRole("heading", { name: "Register" })).toHaveCount(0)
        await expect(authenticatedPage.getByText("This invitation is no longer valid.")).toBeVisible()
        await authenticatedPage.getByRole("button", { name: "Request Invite" }).click()
        await expect(authenticatedPage.getByRole("heading", { name: "Request an Invitation" })).toBeVisible()

        validationFailureStatus = 503
        await authenticatedPage.goto("/register?registration=temporary-failure-token")
        await expect(authenticatedPage.getByText("Invitation verification is temporarily unavailable.")).toBeVisible()
        invitationEmail = "retried-invitation@example.invalid"
        await authenticatedPage.getByRole("button", { name: "Retry" }).click()
        await authenticatedPage.getByRole("heading", { name: "Register" }).waitFor()
        await expect(authenticatedPage.getByRole("textbox", { name: "Email" })).toHaveValue("retried-invitation@example.invalid")

        const registrations: Registration[] = [
            {
                id: "registration:pending-filter",
                email: "pending-filter@example.invalid",
                message: "A pending request",
                status: "pending",
                createdAt: "2026-11-28T12:00:00Z",
                expired: false,
            },
            {
                id: "registration:expired-filter",
                email: "expired-filter@example.invalid",
                status: "invited",
                createdAt: "2026-11-27T12:00:00Z",
                expiresAt: "2026-11-28T12:00:00Z",
                expired: true,
            },
            {
                id: "registration:invited-filter",
                email: "invited-filter@example.invalid",
                status: "invited",
                createdAt: "2026-11-27T12:00:00Z",
                expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
                expired: false,
            },
            {
                id: "registration:redeemed-filter",
                email: "redeemed-filter@example.invalid",
                status: "redeemed",
                createdAt: "2026-11-26T12:00:00Z",
                redeemedAt: "2026-11-27T12:00:00Z",
                expired: false,
            },
        ]
        await authenticatedPage.route("**/api/admin/registration**", route =>
            route.fulfill({ json: registrations }),
        )
        await authenticatedPage.goto("/admin/users")
        await authenticatedPage.getByRole("button", { name: "Registration" }).click()
        await expect(authenticatedPage).toHaveURL(/\/admin\/registration$/)
        await expect(authenticatedPage.getByRole("heading", { name: "Registration" })).toBeVisible()

        const registrationRows = authenticatedPage.locator("article.content-width > ul > li > article.box")
        await expect(registrationRows).toHaveCount(4)
        const pendingRow = registrationRows.filter({ hasText: "pending-filter@example.invalid" })
        await expect(pendingRow.locator(".tag.info")).toBeVisible()
        await authenticatedPage.getByRole("button", { name: "Invited" }).click()
        const invitedRow = registrationRows.filter({ hasText: "invited-filter@example.invalid" })
        await expect(invitedRow).toBeVisible()
        await expect(invitedRow.locator(".tag.warning span")).toHaveText(/^\d+(?:yr|mo|wk|d|h|m)$/)
        await authenticatedPage.getByRole("button", { name: "Expired" }).click()
        await expect(authenticatedPage.getByText("expired-filter@example.invalid")).toBeVisible()
        await expect(authenticatedPage.getByText("pending-filter@example.invalid")).toHaveCount(0)
        await authenticatedPage.getByRole("button", { name: "Rejected" }).click()
        await expect(authenticatedPage.getByText("No registrations match this filter.")).toBeVisible()
        await authenticatedPage.getByRole("button", { name: "All" }).click()

        const inviteForm = authenticatedPage.locator("#invite-form")
        const inviteToggle = authenticatedPage.getByRole("button", { name: "Send Invite" })
        await expect(inviteForm).toBeHidden()
        await expect(inviteToggle).toHaveAttribute("aria-expanded", "false")
        await inviteToggle.click()
        await expect(inviteForm).toBeVisible()
        const hideInviteToggle = authenticatedPage.getByRole("button", { name: "Hide Invite" })
        await expect(hideInviteToggle).toHaveAttribute("aria-expanded", "true")
        await expect(inviteForm.getByPlaceholder("Email")).toBeVisible()
        await hideInviteToggle.click()
        await expect(inviteForm).toBeHidden()

        await updateSettings(authenticatedPage, token, {
            ...requestSettings,
            admin: {
                ...requestSettings.admin,
                registration: { ...requestSettings.admin.registration, mode: "invite" },
            },
        })
        invitationEmail = "manual-invitation@example.invalid"
        await authenticatedPage.goto("/register")
        await expect(authenticatedPage.getByRole("heading", { name: "Invitation Required" })).toBeVisible()
        await expect(authenticatedPage.getByText("A valid invitation is required to register.")).toBeVisible()
        await expect(authenticatedPage.getByLabel("Invitation code")).toHaveCount(0)
        await authenticatedPage.goto("/register?registration=manual-invitation-token")
        await expect(authenticatedPage.getByRole("heading", { name: "Register" })).toBeVisible()
        await expect(authenticatedPage.getByRole("textbox", { name: "Email" })).toHaveValue("manual-invitation@example.invalid")
        await expect(authenticatedPage.getByRole("textbox", { name: "Email" })).toHaveAttribute("readonly", "")

        await authenticatedPage.goto("/admin/users")
        await expect(authenticatedPage.getByRole("button", { name: "Registration" })).toBeVisible()
    }
    finally {
        await updateSettings(authenticatedPage, token, originalSettings)
    }
})
