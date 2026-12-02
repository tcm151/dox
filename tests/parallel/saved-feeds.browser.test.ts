import { randomUUID } from "node:crypto"
import type { SavedFeed } from "../../shared/types"
import { extractId } from "../../shared/utils/records"
import { expect, readAdminSession, test } from "../utils/browser-fixtures"

test("creates, edits, and deletes a saved feed", async ({ authenticatedPage: page }) => {
    test.setTimeout(90_000)
    const admin = await readAdminSession()
    const run = randomUUID().replaceAll("-", "")
    const feedName = `Browser saved feed ${run}`
    const description = `Saved feed description ${run}`
    const apiUrl = (path: string) => new URL(path, page.url()).toString()
    let feedId: string | undefined

    try {
        await page.goto("/feed")
        const yourFeedsButton = page.getByRole("button", { name: "Your Feeds", exact: true })
        await expect(yourFeedsButton).toBeVisible()
        await expect(yourFeedsButton.locator("i")).toHaveClass(/fa-list-ul/)
        await yourFeedsButton.click()
        await expect(page).toHaveURL(/\/feeds\/saved$/)

        await page.goto("/feeds/builder")
        await page.getByRole("textbox", { name: "Name", exact: true }).fill(feedName)
        await page.getByRole("textbox", { name: "Description", exact: true }).fill(description)
        const saveButton = page.locator("button.success").filter({ hasText: "Save" })
        await saveButton.click()
        await expect(page.getByText("Select at least one user, topic, or content type.", { exact: true })).toBeVisible()

        const userSearch = page.getByPlaceholder("Search users...")
        await userSearch.fill(admin.user.name)
        const userOption = page.locator(".autocomplete aside .match.clickable").filter({ hasText: admin.user.name })
        await expect(userOption).toBeVisible()
        await userSearch.press("ArrowDown")
        await userSearch.press("Enter")
        await expect(page.getByRole("list", { name: "Selected users" })).toContainText(admin.user.name)

        await page.getByRole("button", { name: "Posts", exact: true }).click()
        const createResponsePromise = page.waitForResponse(response =>
            new URL(response.url()).pathname === "/api/feed/add"
            && response.request().method() === "POST",
        )
        await saveButton.click()
        const createResponse = await createResponsePromise
        expect(createResponse.ok()).toBe(true)
        const createdFeed = await createResponse.json() as SavedFeed
        feedId = extractId(createdFeed.id)
        if (!feedId) throw new Error("Created feed has no record ID.")
        expect(createdFeed.users).toContain(admin.user.id)
        await expect(page.getByText(`Saved "${feedName}".`, { exact: true })).toBeVisible()

        await page.getByRole("button", { name: "Your Feeds", exact: true }).click()
        await expect(page).toHaveURL(/\/feeds\/saved$/)
        await expect(page.getByRole("heading", { name: feedName, exact: true })).toBeVisible()
        await expect(page.getByText(description, { exact: true })).toBeVisible()
        await expect(page.getByRole("button", { name: "Create Feed", exact: true })).toBeVisible()

        const feedCard = (name: string) => page.locator(".saved-feed-list > li").filter({ hasText: name })
        const feedTags = (name: string) => feedCard(name).getByRole("group", { name: `Filters for ${name}` })
        await expect(feedTags(feedName)).toContainText(admin.user.name)
        await expect(feedTags(feedName)).toContainText("Posts")
        await expect(feedTags(feedName)).toContainText("Any")
        await expect(feedTags(feedName)).toContainText("Hot")
        await feedTags(feedName).getByRole("button", { name: /Edit/ }).click()
        await expect(page).toHaveURL(new RegExp(`/feeds/builder\\?id=${feedId}$`))
        await expect(page.getByRole("heading", { name: "Edit Feed", exact: true })).toBeVisible()
        await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(feedName)
        await expect(page.getByRole("textbox", { name: "Description", exact: true })).toHaveValue(description)
        await expect(page.getByRole("list", { name: "Selected users" })).toContainText(admin.user.name)
        await expect(page.getByRole("button", { name: "Posts", exact: true })).toHaveAttribute("aria-pressed", "true")
        await expect(page.getByLabel("Mode", { exact: true })).toHaveValue("any")
        await expect(page.getByLabel("Default Sort", { exact: true })).toHaveValue("hot")

        const updatedName = `${feedName} Updated`
        const updatedDescription = `${description} updated`
        await page.getByRole("textbox", { name: "Name", exact: true }).fill(updatedName)
        await page.getByRole("textbox", { name: "Description", exact: true }).fill(updatedDescription)
        await page.getByLabel("Mode", { exact: true }).selectOption("all")
        await page.getByLabel("Default Sort", { exact: true }).selectOption("top")
        const updateResponsePromise = page.waitForResponse(response =>
            new URL(response.url()).pathname === `/api/feed/${feedId}/update`
            && response.request().method() === "POST",
        )
        await page.locator("button.success").filter({ hasText: "Update" }).click()
        const updateResponse = await updateResponsePromise
        expect(updateResponse.ok()).toBe(true)
        await expect(page.getByText(`Updated "${updatedName}".`, { exact: true })).toBeVisible()

        await page.getByRole("button", { name: "Your Feeds", exact: true }).click()
        await expect(feedCard(updatedName)).toBeVisible()
        await expect(page.getByText(updatedDescription, { exact: true })).toBeVisible()
        await expect(feedTags(updatedName)).toContainText("All")
        await expect(feedTags(updatedName)).toContainText("Top")

        await feedTags(updatedName).getByRole("button", { name: /Delete/ }).click()
        const confirmation = page.getByRole("dialog", { name: "Confirm Deletion" })
        await expect(confirmation).toBeVisible()
        const deleteResponsePromise = page.waitForResponse(response =>
            new URL(response.url()).pathname === `/api/feed/${feedId}/delete`
            && response.request().method() === "POST",
        )
        await confirmation.getByRole("button", { name: "Yes", exact: true }).click()
        const deleteResponse = await deleteResponsePromise
        expect(deleteResponse.ok()).toBe(true)
        feedId = undefined
        await expect(feedCard(updatedName)).toHaveCount(0)
    }
    finally {
        if (feedId) {
            const deleteResponse = await page.request.post(apiUrl(`/api/feed/${feedId}/delete`), {
                headers: { Authorization: admin.accessToken },
            })
            expect(deleteResponse.ok()).toBe(true)
        }
    }
})
