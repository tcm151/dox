import { expect, seedBrowserSession, test } from "../utils/browser-fixtures"

const sampleThread = "A representative thread seeded for browser integration tests."

test("opens the seeded thread from the thread feed", async ({ page }) => {
    await page.goto("/feed/threads")

    const threadPreview = page.locator("article.thread").filter({ hasText: sampleThread })
    await expect(threadPreview).toBeVisible()
    await expect(threadPreview.locator('[title="Responses"]')).toContainText("0")
    await threadPreview.getByText(sampleThread, { exact: true }).click()

    await expect(page).toHaveURL(/\/thread\/[^/]+$/)
    await expect(page.locator(".thread-detail").getByText(sampleThread, { exact: true })).toBeVisible()
})

test("shows quarantined thread state without hiding its content", async ({ page }) => {
    let intercepted = false
    await page.route(/\/api\/thread\/[^/]+$/, async (route) => {
        const response = await route.fetch()
        const body: unknown = await response.json()
        if (!body || typeof body !== "object" || Array.isArray(body)) {
            throw new Error("Thread API response was not an object.")
        }

        intercepted = true
        await route.fulfill({ response, json: { ...body, status: "quarantined" } })
    })

    await page.goto("/feed/threads")
    const threadPreview = page.locator("article.thread").filter({ hasText: sampleThread })
    await expect(threadPreview).toBeVisible()
    await threadPreview.getByText(sampleThread, { exact: true }).click()

    await expect(page).toHaveURL(/\/thread\/[^/]+$/)
    const threadPage = page.locator(".thread-detail")
    await expect(threadPage.getByText("Removed", { exact: true })).toBeVisible()
    await expect(threadPage.getByText(sampleThread, { exact: true })).toBeVisible()
    expect(intercepted).toBe(true)
})

test("shows a sign-in hint when a guest tries to reply", async ({ page }) => {
    await page.goto("/feed/threads")

    const threadPreview = page.locator("article.thread").filter({ hasText: sampleThread })
    await expect(threadPreview).toBeVisible()
    await threadPreview.getByText(sampleThread, { exact: true }).click()
    await expect(page).toHaveURL(/\/thread\/[^/]+$/)
    const threadPage = page.locator(".thread-detail")
    await expect(threadPage.getByText(sampleThread, { exact: true })).toBeVisible()
    const replyButton = threadPage.locator("button:has(.fa-reply-all)")
    await expect(replyButton).toHaveAccessibleName("Reply")
    await expect(replyButton).toBeVisible()
    await replyButton.click()
    const composer = page.locator(".reply-composer")
    await composer.locator("textarea").fill("Guest reply attempt")
    const submit = composer.locator("button.success:has(.fa-solid)")
    await expect(submit).toHaveAccessibleName("Reply")
    await submit.click()

    await expect(page.locator(".hint.warning"))
        .toContainText("You must be logged in to interact with others.")
})

test("shows the edit action to the thread author", async ({ page, exampleServer }) => {
    const threadAuthor = exampleServer.users.threadAuthor
    await seedBrowserSession(page, threadAuthor)
    await page.goto("/feed/threads")

    const threadPreview = page.locator("article.thread").filter({ hasText: sampleThread })
    await threadPreview.getByText(sampleThread, { exact: true }).click()
    await expect(page).toHaveURL(/\/thread\/[^/]+$/)
    const optionsAction = page.locator(".thread-detail button:has(.fa-ellipsis)")
    await expect(optionsAction).toHaveAccessibleName("Options")
    await optionsAction.click()

    const optionsWindow = page.getByRole("dialog")
    await expect(optionsWindow.getByRole("button", { name: "Edit" })).toBeVisible()
})

test("hides thread tag actions from moderators without topic assignment", async ({ page, exampleServer }) => {
    const session = exampleServer.users.unassignedModerator
    await page.route(/\/api\/thread\/[^/]+$/, async (route) => {
        const response = await route.fetch()
        const thread = await response.json()
        await route.fulfill({ response, json: { ...thread, topics: ["topic:unassignedBrowserTest"] } })
    })
    await seedBrowserSession(page, session)
    await page.goto("/feed/threads")

    const threadPreview = page.locator("article.thread").filter({ hasText: sampleThread })
    await threadPreview.getByText(sampleThread, { exact: true }).click()
    await expect(page).toHaveURL(/\/thread\/[^/]+$/)
    const optionsAction = page.locator(".thread-detail button:has(.fa-ellipsis)")
    await expect(optionsAction).toHaveAccessibleName("Options")
    await optionsAction.click()

    const optionsWindow = page.getByRole("dialog")
    await expect(optionsWindow.getByRole("button", { name: "Pin" })).toHaveCount(0)
    await expect(optionsWindow.getByRole("button", { name: "NSFW" })).toHaveCount(0)
})

test("opens the seeded thread options without changing it", async ({ authenticatedPage }) => {
    await authenticatedPage.goto("/feed/threads")

    const threadPreview = authenticatedPage.locator("article.thread").filter({ hasText: sampleThread })
    await threadPreview.getByText(sampleThread, { exact: true }).click()
    await expect(authenticatedPage).toHaveURL(/\/thread\/[^/]+$/)
    const threadPage = authenticatedPage.locator(".thread-detail")
    await expect(threadPage.getByText(sampleThread, { exact: true })).toBeVisible()
    const optionsAction = threadPage.locator("button:has(.fa-ellipsis)")
    await expect(optionsAction).toHaveAccessibleName("Options")
    await optionsAction.click()

    const optionsWindow = authenticatedPage.getByRole("dialog")
    await expect(optionsWindow).toBeVisible()
    await expect(optionsWindow.getByRole("button", { name: /Pin/ })).toBeVisible()
    await expect(optionsWindow.getByRole("button", { name: "Lock" })).toBeVisible()
    await expect(optionsWindow.getByRole("button", { name: "Unlock" })).toHaveCount(0)
    await expect(optionsWindow.getByRole("button", { name: "Slow" })).toBeVisible()
    await expect(optionsWindow.getByRole("button", { name: "Delete" })).toBeVisible()
    await optionsWindow.locator("button.close").click()
    await expect(optionsWindow).toBeHidden()
})