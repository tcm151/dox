import { expect, test } from "../utils/browser-fixtures"

test("keeps a profile username cooldown response as a warning", async ({ authenticatedPage }) => {
    const message = "You must wait before changing your username again."
    const requestId = `profile-cooldown-${Date.now()}`

    await authenticatedPage.route("**/api/profile/update", route => route.fulfill({
        status: 409,
        contentType: "application/json",
        headers: { "x-request-id": requestId },
        body: JSON.stringify({ statusCode: 409, statusMessage: message }),
    }))

    await authenticatedPage.goto("/profile/account")
    await authenticatedPage.getByRole("button", { name: "Update" }).click()

    await expect(authenticatedPage.locator(".hint.warning")).toContainText(message)
    await expect(authenticatedPage.locator(".hint.danger")).toHaveCount(0)
})

test("keeps a rate-limited thread reply retryable as a warning", async ({ authenticatedPage: page }) => {
    const message = "Please wait before replying again."
    let attempts = 0

    await page.route(/\/api\/thread\/[^/]+\/reply$/, async route => {
        attempts += 1
        await route.fulfill({
            status: 429,
            contentType: "application/json",
            body: JSON.stringify({ statusCode: 429, statusMessage: message }),
        })
    })

    await page.goto("/feed/threads")
    const sampleThread = "A representative thread seeded for browser integration tests."
    const threadPreview = page.locator(".thread.clickable").filter({ hasText: sampleThread })
    await threadPreview.locator(".main").click()
    await page.getByRole("button", { name: "Reply", exact: true }).click()

    const composer = page.locator(".reply-composer")
    const content = `Retryable thread reply ${Date.now()}`
    const textarea = composer.locator("textarea")
    const submit = composer.getByRole("button", { name: "Reply", exact: true })
    await textarea.fill(content)
    await submit.click()

    await expect(page.locator(".hint.warning")).toContainText(message)
    await expect(page.locator(".hint.danger")).toHaveCount(0)
    await expect(textarea).toHaveValue(content)
    await expect(submit).toBeEnabled()
    expect(attempts).toBe(1)
})
