import { extractId } from "../../shared/utils/records"
import { expect, test } from "../utils/browser-fixtures"

test("renders and navigates the home and posts feeds with shared sample data", async ({ page, exampleData }) => {
    const postId = extractId(exampleData.posts[0])
    if (!postId) throw new Error("The shared feed fixture is missing its sample post.")

    await page.goto("/feed/home")

    const samplePost = page.locator(".feed-items").getByRole("article").filter({
        has: page.locator(`a[href="/post/${postId}"]`),
    })
    await expect(samplePost).toBeVisible()
    await expect(samplePost.locator(".content-preview")).toHaveText(/\S/)

    await expect(page.getByRole("button", { name: "Hot", exact: true })).toHaveClass(/\bselected\b/)
    const newSort = page.getByRole("button", { name: "New", exact: true })
    await newSort.click()
    await expect(newSort).toHaveClass(/\bselected\b/)

    await page.getByRole("link", { name: /Posts/ }).click()
    await expect(page).toHaveURL(/\/feed\/posts$/)
    await expect(page.getByRole("button", { name: "Refresh Feed", exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "Submit", exact: true })).toBeVisible()
    await expect(samplePost).toBeVisible()
})
