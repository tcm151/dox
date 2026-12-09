import { expect, seedBrowserSession, test } from "../utils/browser-fixtures"

test("redirects signed-out visitors away from Store pages", async ({ page }) => {
    await page.goto("/store/offers")

    await expect(page).toHaveURL(/\/feed\/home$/)
    await expect(page.getByRole("heading", { name: "Store" })).toHaveCount(0)
})

test("directs visitors without the confirmed trait to account confirmation", async ({ page, authenticatedSession }) => {
    expect(authenticatedSession.user.traits).toContain("confirmed")
    await seedBrowserSession(page, {
        ...authenticatedSession,
        user: {
            ...authenticatedSession.user,
            traits: authenticatedSession.user.traits.filter(trait => trait !== "confirmed"),
        },
    })

    await page.goto("/store/purchases")

    await expect(page).toHaveURL(/\/profile\/misc$/)
    await expect(page.getByRole("heading", { name: "Store" })).toHaveCount(0)
})
