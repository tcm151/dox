import { expect, test } from "../utils/browser-fixtures"

test("renders and navigates the home and posts feeds with shared sample data", async ({ page, exampleServer }) => {
    expect(exampleServer.users.postAuthor.user.name).toMatch(/^Example/)
    await page.goto("/feed/home")

    await expect(page.getByText("Browser suite sample post", { exact: true })).toBeVisible()
    const samplePost = page.locator(".post.clickable").filter({ hasText: "Browser suite sample post" })
    await expect(samplePost.locator(".content-preview")).toContainText("A representative post seeded for browser integration tests.")
    await expect(page.getByTitle("New")).toBeVisible()
    await page.getByTitle("Hot").click()
    await expect(page.getByTitle("Hot")).toHaveClass(/selected/)

    await page.getByRole("link", { name: /Posts/ }).click()
    await expect(page).toHaveURL(/\/feed\/posts$/)
    await expect(page.locator("header.sorting")).toBeVisible()
    await expect(page.locator("header.sorting button:has(.fa-feather)")).toBeVisible()
    await expect(page.getByText("Browser suite sample post", { exact: true })).toBeVisible()
})
