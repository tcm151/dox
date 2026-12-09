import type { Page } from "@playwright/test"
import { extractId } from "../../shared/utils/records"
import { expect, seedBrowserSession, test } from "../utils/browser-fixtures"

async function openPost(page: Page, postId: string) {
    await page.route(url => new URL(url).pathname === `/api/post/${postId}/visit`, route =>
        route.fulfill({ json: 1 }),
    )
    await page.goto(`/post/${postId}`)
    await expect(page.getByRole("heading", { name: "Browser suite sample post" })).toBeVisible()
}

async function openPostAward(page: Page) {
    await page.locator(".post button:has(.fa-ellipsis)").click()
    await page.getByRole("dialog", { name: "Options" }).getByRole("button", { name: "Award" }).click()
    return page.getByRole("dialog", { name: "Confirm Award" })
}

test.describe("shared award workflow", () => {
    test("requires confirmation and refreshes the post after a successful award", async ({ page, authenticatedSession, exampleData }) => {
        await seedBrowserSession(page, {
            ...authenticatedSession,
            user: { ...authenticatedSession.user, tokens: 1024 },
        })

        const postRecord = exampleData.posts[0]
        if (!postRecord) throw new Error("The shared post fixture is missing.")
        const postId = extractId(postRecord)
        if (!postId) throw new Error("The shared post fixture has an invalid record ID.")

        let awardRequests = 0
        await page.route(url => new URL(url).pathname === `/api/award/post/${postId}`, async (route) => {
            if (route.request().method() !== "POST") return route.continue()
            awardRequests += 1
            await route.fulfill({ status: 204 })
        })
        await openPost(page, postId)

        let confirmation = await openPostAward(page)
        await expect(confirmation).toContainText("It will cost 64 tokens.")
        await confirmation.getByRole("button", { name: "No" }).click()
        await expect(page.getByRole("dialog", { name: "Confirm Award" })).toHaveCount(0)
        expect(awardRequests).toBe(0)

        confirmation = await openPostAward(page)
        const postRefresh = page.waitForRequest(request =>
            request.method() === "GET"
            && new URL(request.url()).pathname === `/api/post/${postId}`,
        )
        await confirmation.getByRole("button", { name: "Yes" }).click()
        await postRefresh

        await expect(page.getByText("Successfully awarded post.", { exact: true })).toBeVisible()
        expect(awardRequests).toBe(1)
    })

    test("blocks thread awards when the wallet cannot cover the cost", async ({ page, authenticatedSession, exampleData }) => {
        await seedBrowserSession(page, {
            ...authenticatedSession,
            user: { ...authenticatedSession.user, tokens: 63 },
        })

        const threadRecord = exampleData.threads[0]
        if (!threadRecord) throw new Error("The shared thread fixture is missing.")
        const threadId = extractId(threadRecord)
        if (!threadId) throw new Error("The shared thread fixture has an invalid record ID.")

        let awardRequests = 0
        await page.route(url => new URL(url).pathname === `/api/award/thread/${threadId}`, async (route) => {
            if (route.request().method() !== "POST") return route.continue()
            awardRequests += 1
            await route.fulfill({ status: 204 })
        })
        await page.route(url => new URL(url).pathname === `/api/thread/${threadId}/visit`, route =>
            route.fulfill({ json: 1 }),
        )
        await page.goto(`/thread/${threadId}`)
        await expect(page.locator(".thread-detail")).toBeVisible()
        await page.getByRole("button", { name: "Options", exact: true }).click()
        await page.getByRole("dialog", { name: "Options" }).getByRole("button", { name: "Award" }).click()

        await expect(page.getByText("You don't have enough tokens.", { exact: true })).toBeVisible()
        await expect(page.getByRole("dialog", { name: "Confirm Award" })).toHaveCount(0)
        expect(awardRequests).toBe(0)
    })

    test("reports award API failures with target-specific feedback", async ({ page, authenticatedSession, exampleData }) => {
        await seedBrowserSession(page, {
            ...authenticatedSession,
            user: { ...authenticatedSession.user, tokens: 1024 },
        })

        const postRecord = exampleData.posts[0]
        if (!postRecord) throw new Error("The shared post fixture is missing.")
        const postId = extractId(postRecord)
        if (!postId) throw new Error("The shared post fixture has an invalid record ID.")

        await page.route(url => new URL(url).pathname === `/api/award/post/${postId}`, async (route) => {
            if (route.request().method() !== "POST") return route.continue()
            await route.fulfill({ status: 409, json: { message: "Award is no longer available." } })
        })
        await openPost(page, postId)
        const confirmation = await openPostAward(page)
        await confirmation.getByRole("button", { name: "Yes" }).click()

        await expect(page.getByText("Award is no longer available.", { exact: true })).toBeVisible()
        await expect(page.getByText("Successfully awarded post.", { exact: true })).toHaveCount(0)
    })

    test("uses the shared flow for user awards and refreshes the current profile", async ({ page, authenticatedSession, exampleServer }) => {
        await seedBrowserSession(page, {
            ...authenticatedSession,
            user: { ...authenticatedSession.user, tokens: 1024 },
        })

        const user = exampleServer.users.awardTarget.user
        const userId = extractId(user.id)
        if (!userId) throw new Error("The award target fixture has an invalid record ID.")

        let awardRequests = 0
        await page.route(url => new URL(url).pathname === `/api/award/user/${userId}`, async (route) => {
            if (route.request().method() !== "POST") return route.continue()
            awardRequests += 1
            await route.fulfill({ status: 204 })
        })
        await page.route(url => new URL(url).pathname === `/api/user/${userId}/visit`, route =>
            route.fulfill({ json: 1 }),
        )
        await page.goto(`/user/${userId}`)
        await expect(page.getByRole("heading", { name: user.name })).toBeVisible()
        await page.getByRole("button", { name: "Actions", exact: true }).click()
        const options = page.getByRole("dialog", { name: "Options" })
        await options.getByRole("button", { name: "Award" }).click()
        const confirmation = page.getByRole("dialog", { name: "Confirm Award" })
        const profileRefresh = page.waitForRequest(request =>
            new URL(request.url()).pathname === "/api/profile",
        )
        await confirmation.getByRole("button", { name: "Yes" }).click()
        await profileRefresh

        await expect(page.getByText("Successfully awarded user.", { exact: true })).toBeVisible()
        expect(awardRequests).toBe(1)
    })
})
