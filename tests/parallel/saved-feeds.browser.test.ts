import { randomUUID } from "node:crypto"
import type { Page } from "@playwright/test"
import type { Feed } from "../../shared/types"
import type { SavedFeedInput } from "../../shared/types/requests"
import { extractId } from "../../shared/utils/records"
import { expect, readAdminSession, seedBrowserSession, test } from "../utils/browser-fixtures"

async function expectDefaultFooter(page: Page) {
    await page.locator(".page").evaluateAll(elements => elements.forEach(element => { element.scrollTop = 0 }))
    const footer = page.locator("footer")
    await expect(footer).toHaveCount(1)
    await footer.scrollIntoViewIfNeeded()
    await expect(footer).toBeInViewport()
    await expect(footer).toBeVisible()
    await expect(footer.getByRole("link", { name: "About", exact: true })).toHaveAttribute("href", "/about")
    await expect(footer.getByRole("link", { name: "Contact", exact: true })).toHaveAttribute("href", "/contact")
}

test.describe("saved feeds", () => {
    test("does not add empty scrolling before the footer on a short feed page", async ({ authenticatedPage: page }) => {
        await page.goto("/feeds/saved")

        const main = page.locator("main.page")
        const footer = page.locator("footer")
        await expect(page.getByRole("heading", { name: "Your Feeds", exact: true })).toBeVisible()
        await expect(footer).toBeInViewport()

        const { scrollHeight, clientHeight } = await main.evaluate(element => ({
            scrollHeight: element.scrollHeight,
            clientHeight: element.clientHeight,
        }))
        expect(scrollHeight).toBeLessThanOrEqual(clientHeight)
    })

    test("creates, edits, and deletes a saved feed", async ({ authenticatedPage: page, apiUrl }) => {
        test.setTimeout(90_000)
        const admin = await readAdminSession()
        const run = randomUUID().replaceAll("-", "")
        const feedName = `Browser saved feed ${run}`
        const description = `Saved feed description ${run}`
        let feedId: string | undefined

        try {
            await page.goto("/feed")
            await expectDefaultFooter(page)
            const yourFeedsButton = page.getByRole("button", { name: "Your Feeds", exact: true })
            await expect(yourFeedsButton).toBeVisible()
            await expect(yourFeedsButton.locator("i")).toHaveClass(/fa-list-ul/)
            await yourFeedsButton.click()
            await expect(page).toHaveURL(/\/feeds\/saved$/)
            await expectDefaultFooter(page)

            await page.goto("/feeds/builder")
            await expect(page.getByRole("contentinfo")).toHaveCount(0)
            await page.getByRole("textbox", { name: "Name", exact: true }).fill(feedName)
            await page.getByRole("textbox", { name: "Description", exact: true }).fill(description)
            const saveButton = page.locator("button.success").filter({ hasText: "Save" })
            await page.clock.install()
            await saveButton.click()
            await expect(page.getByText("Select at least one user, topic, or content type.", { exact: true })).toBeVisible()
            await page.clock.resume()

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
            const createdFeed = await createResponse.json() as Feed
            feedId = extractId(createdFeed.id)
            if (!feedId) throw new Error("Created feed has no record ID.")
            expect(createdFeed.users).toContainEqual({ id: admin.user.id, name: admin.user.name })
            await expect(page.getByText(`Saved "${feedName}".`, { exact: true })).toBeVisible()

            await page.getByRole("button", { name: "Your Feeds", exact: true }).click()
            await expect(page).toHaveURL(/\/feeds\/saved$/)
            await expectDefaultFooter(page)
            await expect(page.getByRole("heading", { name: feedName, exact: true })).toBeVisible()
            await expect(page.getByText(description, { exact: true })).toBeVisible()
            await expect(page.getByRole("button", { name: "Discover", exact: true })).toBeVisible()
            await expect(page.getByRole("button", { name: "Create Feed", exact: true })).toBeVisible()

            const feedDetailLink = page.getByRole("link", { name: `Open feed: ${feedName}`, exact: true })
            await expect(feedDetailLink).toBeVisible()
            let focusedByKeyboard = await feedDetailLink.evaluate(link => link.matches(":focus-visible"))
            for (let attempt = 0; attempt < 100 && !focusedByKeyboard; attempt++) {
                await page.keyboard.press("Tab")
                focusedByKeyboard = await feedDetailLink.evaluate(link => link.matches(":focus-visible"))
            }
            expect(focusedByKeyboard).toBe(true)
            await expect(feedDetailLink).toBeFocused()
            await page.keyboard.press("Enter")
            await expect(page).toHaveURL(new RegExp(`/feeds/${feedId}$`))
            await expectDefaultFooter(page)
            await expect(page.getByRole("heading", { name: feedName, exact: true })).toBeVisible()
            await page.goto("/feeds/saved")
            await page.getByRole("heading", { name: feedName, exact: true }).click()
            await expect(page).toHaveURL(new RegExp(`/feeds/${feedId}$`))
            await page.goto("/feeds/saved")

            const feedCard = (name: string) => page.locator(".saved-feed-list > li").filter({ hasText: name })
            const feedTags = (name: string) => feedCard(name).getByRole("group", { name: `Filters for ${name}` })
            const feedOptions = (name: string) => feedCard(name).getByRole("button", { name: "Actions" })
            await expect(feedTags(feedName)).toContainText(admin.user.name)
            await expect(feedTags(feedName)).toContainText("Posts")
            await expect(feedTags(feedName)).toContainText("Any")
            await expect(feedTags(feedName)).toContainText("Hot")
            await feedOptions(feedName).click()
            await page.getByRole("button", { name: "Edit", exact: true }).click()
            await expect(page).toHaveURL(new RegExp(`/feeds/builder\\?id=${feedId}$`))
            await expect(page.getByRole("heading", { name: "Edit Feed", exact: true })).toBeVisible()
            await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(feedName)
            await expect(page.getByRole("textbox", { name: "Description", exact: true })).toHaveValue(description)
            await expect(page.getByRole("list", { name: "Selected users" })).toContainText(admin.user.name)
            await expect(page.getByRole("button", { name: "Posts", exact: true })).toHaveAttribute("aria-pressed", "true")
            await expect(page.getByLabel("Match Mode", { exact: true })).toHaveValue("any")
            await expect(page.getByLabel("Default Sort", { exact: true })).toHaveValue("hot")

            const updatedName = `${feedName} Updated`
            const updatedDescription = `${description} updated`
            await page.getByRole("textbox", { name: "Name", exact: true }).fill(updatedName)
            await page.getByRole("textbox", { name: "Description", exact: true }).fill(updatedDescription)
            await page.getByLabel("Match Mode", { exact: true }).selectOption("all")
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

            const topFeedResponse = page.waitForResponse(response =>
                new URL(response.url()).pathname === `/api/feed/${feedId}/items`
                && new URL(response.url()).searchParams.get("sortBy") === "top",
            )
            await feedOptions(updatedName).click()
            await page.getByRole("button", { name: "View", exact: true }).click()
            await expect(page).toHaveURL(new RegExp(`/feeds/${feedId}$`))
            await topFeedResponse
            await expect(page.getByRole("heading", { name: updatedName, exact: true })).toBeVisible()
            const detailFilters = page.getByRole("group", { name: `Filters for ${updatedName}` })
            await expect(detailFilters).toContainText(admin.user.name)
            await expect(detailFilters).toContainText("Posts")
            await expect(detailFilters).toContainText("All")
            await expect(detailFilters).toContainText("Top")

            const newFeedResponse = page.waitForResponse(response =>
                new URL(response.url()).pathname === `/api/feed/${feedId}/items`
                && new URL(response.url()).searchParams.get("sortBy") === "new",
            )
            const newSortButton = page.getByRole("button", { name: /New/ })
            await newSortButton.click()
            await expect(newSortButton).toHaveClass(/selected/)
            await expect(page).toHaveURL(new RegExp(`/feeds/${feedId}$`))
            await newFeedResponse

            const defaultSortResponse = page.waitForResponse(response =>
                new URL(response.url()).pathname === `/api/feed/${feedId}/items`
                && new URL(response.url()).searchParams.get("sortBy") === "top",
            )
            await page.reload()
            await expect(page).toHaveURL(new RegExp(`/feeds/${feedId}$`))
            await defaultSortResponse
            await expect(page.getByRole("heading", { name: updatedName, exact: true })).toBeVisible()

            await page.goto("/feeds/saved")
            await expect(feedTags(updatedName)).toContainText("Top")
            await feedOptions(updatedName).click()
            await page.getByRole("button", { name: "Delete", exact: true }).click()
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

    test("public feeds are discoverable and read-only for followers", async ({ authenticatedPage: ownerPage, exampleServer }) => {
        test.setTimeout(30_000)
        const admin = await readAdminSession()
        const follower = exampleServer.users.sampleUser04
        const run = randomUUID().replaceAll("-", "")
        const feedName = `Public browser feed ${run}`
        const description = `Public feed description ${run}`
        let feedId: string | undefined

        try {
            await ownerPage.goto("/feeds/builder")
            await ownerPage.getByRole("textbox", { name: "Name", exact: true }).fill(feedName)
            await ownerPage.getByRole("textbox", { name: "Description", exact: true }).fill(description)
            await ownerPage.getByRole("button", { name: "Posts", exact: true }).click()
            await ownerPage.getByLabel("Visibility", { exact: true }).selectOption("public")

            const createResponsePromise = ownerPage.waitForResponse(response =>
                new URL(response.url()).pathname === "/api/feed/add"
                && response.request().method() === "POST",
            )
            await ownerPage.locator("button.success").filter({ hasText: "Save" }).click()
            const createResponse = await createResponsePromise
            expect(createResponse.ok()).toBe(true)
            const createdFeed = await createResponse.json() as Feed
            const createdFeedId = extractId(createdFeed.id)
            if (!createdFeedId) throw new Error("Created feed has no record ID.")
            feedId = createdFeedId
            expect(createdFeed.visibility).toBe("public")

            await seedBrowserSession(ownerPage, follower)
            const followerPage = ownerPage
            const updateVisibility = async (visibility: Feed["visibility"]) => {
                const input: SavedFeedInput = {
                    name: createdFeed.name,
                    description: createdFeed.description,
                    users: createdFeed.users.map(({ id }) => id),
                    topics: createdFeed.topics.map(({ id }) => id),
                    types: createdFeed.types,
                    mode: createdFeed.mode,
                    sort: createdFeed.sort,
                    visibility,
                }
                const updateResponse = await ownerPage.request.post(
                    new URL(`/api/feed/${createdFeedId}/update`, ownerPage.url()).toString(),
                    { headers: { Authorization: admin.accessToken }, data: input },
                )
                expect(updateResponse.ok()).toBe(true)
                return await updateResponse.json() as Feed
            }

            await followerPage.goto("/feeds/discover")
            await expectDefaultFooter(followerPage)
            await expect(followerPage.getByRole("heading", { name: "Discover Feeds", exact: true })).toBeVisible()
            const publicCard = followerPage.locator("ul li").filter({ hasText: feedName })
            await expect(publicCard).toContainText("Public")

            await publicCard.getByRole("button", { name: "Actions" }).click()
            await followerPage.getByRole("button", { name: "Follow", exact: true }).click()
            await expect(followerPage.getByText(`Followed "${feedName}".`, { exact: true })).toBeVisible()

            await followerPage.goto("/feeds/saved")
            const followedCard = followerPage.locator("ul li").filter({ hasText: feedName })
            await expect(followedCard).toBeVisible()
            await followedCard.getByRole("button", { name: "Actions" }).click()
            await expect(followerPage.getByRole("button", { name: "View", exact: true })).toBeVisible()
            await expect(followerPage.getByRole("button", { name: "Unfollow", exact: true })).toBeVisible()
            await expect(followerPage.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0)
            await expect(followerPage.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0)
            await followerPage.getByRole("button", { name: "View", exact: true }).click()
            await expect(followerPage).toHaveURL(new RegExp(`/feeds/${createdFeedId}$`))
            await expectDefaultFooter(followerPage)
            await expect(followerPage.getByRole("heading", { name: feedName, exact: true })).toBeVisible()

            const privateFeed = await updateVisibility("private")
            expect(privateFeed.followers).toContain(follower.user.id)
            await followerPage.goto("/feeds/saved")
            await expect(followedCard).toHaveCount(0)
            await followerPage.goto("/feeds/discover")
            await expect(followerPage.locator("ul li").filter({ hasText: feedName })).toHaveCount(0)

            const republishedFeed = await updateVisibility("public")
            expect(republishedFeed.followers).toContain(follower.user.id)
            await followerPage.goto("/feeds/saved")
            await expect(followedCard).toBeVisible()
            await followedCard.getByRole("button", { name: "Actions" }).click()
            await expect(followerPage.getByRole("button", { name: "Unfollow", exact: true })).toBeVisible()

            const deleteResponse = await ownerPage.request.post(
                new URL(`/api/feed/${createdFeedId}/delete`, ownerPage.url()).toString(),
                { headers: { Authorization: admin.accessToken } },
            )
            expect(deleteResponse.ok()).toBe(true)
            expect(await deleteResponse.json()).toBe(true)
            feedId = undefined
            await followerPage.goto("/feeds/saved")
            await expect(followerPage.locator("ul li").filter({ hasText: feedName })).toHaveCount(0)
        }
        finally {
            if (feedId) {
                const response = await ownerPage.request.post(new URL(`/api/feed/${feedId}/delete`, ownerPage.url()).toString(), {
                    headers: { Authorization: admin.accessToken },
                })
                expect(response.ok()).toBe(true)
            }
        }
    })
})
