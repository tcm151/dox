import { expect, test } from "../utils/browser-fixtures"

test("hides token offers when checkout is disabled", async ({ authenticatedPage }) => {
    await authenticatedPage.goto("/store")

    await expect(authenticatedPage.getByRole("list", { name: "Token offers" })).toHaveCount(0)
    await expect(authenticatedPage.getByRole("status")).toContainText("Token purchases are currently unavailable.")
})
