import type { AppSettings } from "../../shared/types"
import { extractId } from "../../shared/utils/records"
import { expect, seedBrowserSession, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

test("saves and clears the Hot ranking window in Admin Settings", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
    const settingsUrl = apiUrl("/api/admin/settings/default/update")
    const originalResponse = await page.request.get(apiUrl("/api/settings/default"))
    expect(originalResponse.ok()).toBe(true)
    const original = await originalResponse.json() as AppSettings
    const openFeeds = async () => {
        await page.goto("/admin/settings")
        await page.getByRole("navigation", { name: "Settings sections" })
            .getByRole("button", { name: "Feeds", exact: true }).click()
    }
    const save = async () => {
        const update = page.waitForResponse(response => response.url() === settingsUrl && response.request().method() === "POST")
        await page.getByRole("button", { name: "Save", exact: true }).click()
        const response = await update
        expect(response.ok()).toBe(true)
        return await response.json() as AppSettings
    }

    try {
        await openFeeds()
        const window = page.getByRole("spinbutton", { name: "hot sorting window", exact: true })
        await expect(window).toHaveValue("")
        await window.fill("24")
        expect((await save()).feeds.hot.window).toBe(24)

        await openFeeds()
        await expect(window).toHaveValue("24")
        await window.clear()
        expect((await save()).feeds.hot).toEqual(original.feeds.hot)

        await openFeeds()
        await expect(window).toHaveValue("")
    }
    finally {
        const response = await page.request.post(settingsUrl, {
            headers: { Authorization: authenticatedSession.accessToken },
            data: original,
        })
        expect(response.ok()).toBe(true)
    }
})

test("provides not-found recovery at the Search shortcut when Search is disabled", async ({ authenticatedSession, apiUrl, page }) => {
    const headers = { Authorization: authenticatedSession.accessToken }
    const settingsResponse = await page.request.get(apiUrl("/api/settings/default"), { headers })
    expect(settingsResponse.ok()).toBe(true)
    const original = await settingsResponse.json() as AppSettings
    const settingsUrl = apiUrl(`/api/admin/settings/${extractId(original.id)}/update`)

    try {
        const update = await page.request.post(settingsUrl, { headers, data: { ...original, feeds: { ...original.feeds, search: false } } })
        expect(update.ok()).toBe(true)

        const response = await page.goto("/search?text=disabled")
        expect(response?.status()).toBe(404)
        await expect(page).toHaveURL("/search?text=disabled")
        await expect(page.getByRole("heading", { name: "Page Not Found", exact: true })).toBeVisible()
        await expect(page.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("href", "/feed")
    }
    finally {
        expect((await page.request.post(settingsUrl, { headers, data: original })).ok()).toBe(true)
    }
})

test("shows the Links tab only when its feed is enabled", async ({ authenticatedSession, authenticatedPage: page, apiUrl, databaseQuery }) => {
    const uniqueId = uniqueTestId()
    const title = `Dedicated link feed ${uniqueId}`
    const accessToken = authenticatedSession.accessToken
    const userId = authenticatedSession.user.id
    let originalSettings: AppSettings | undefined
    let created = false

    const updateFeedEnabled = async (enabled: boolean) => {
        if (!originalSettings) throw new Error("App settings were not loaded")
        return page.request.post(apiUrl(`/api/admin/settings/${extractId(originalSettings.id)}/update`), {
            headers: { Authorization: accessToken },
            data: { ...originalSettings, feeds: { ...originalSettings.feeds, links: enabled } },
        })
    }

    try {
        const settingsResponse = await page.request.get(apiUrl("/api/settings/default"), {
            headers: { Authorization: accessToken },
        })
        expect(settingsResponse.ok()).toBe(true)
        originalSettings = await settingsResponse.json() as AppSettings

        const createResponse = await databaseQuery(accessToken, `CREATE ONLY link:dedicatedFeed${uniqueId} SET user = ${userId}, title = ${JSON.stringify(title)}, url = "https://example.invalid/article", topics = [];`)
        expect(createResponse.ok()).toBe(true)
        created = true

        const disableResponse = await updateFeedEnabled(false)
        expect(disableResponse.ok()).toBe(true)
        await page.goto("/feed/home")
        await expect(page.getByRole("link", { name: /Links/ })).toHaveCount(0)

        const enableResponse = await updateFeedEnabled(true)
        expect(enableResponse.ok()).toBe(true)
        await page.reload()
        const linksTab = page.getByRole("link", { name: /Links/ })
        await expect(linksTab).toBeVisible()
        await linksTab.click()
        await expect(page).toHaveURL(/\/feed\/links$/)
        await expect(page.locator(".link-preview").filter({ hasText: title })).toBeVisible()
    }
    finally {
        try {
            if (created) {
                const deleteResponse = await databaseQuery(accessToken, `DELETE link:dedicatedFeed${uniqueId};`)
                expect(deleteResponse.ok()).toBe(true)
            }
        }
        finally {
            if (originalSettings) {
                const restoreResponse = await updateFeedEnabled(originalSettings.feeds.links)
                expect(restoreResponse.ok()).toBe(true)
            }
        }
    }
})

test("allows admins to disable saved feeds", async ({ authenticatedSession, authenticatedPage: page, apiUrl }) => {
    const accessToken = authenticatedSession.accessToken
    let originalSettings: AppSettings | undefined

    const updateSavedFeeds = async (enabled: boolean) => {
        if (!originalSettings) throw new Error("App settings were not loaded")
        return page.request.post(apiUrl(`/api/admin/settings/${extractId(originalSettings.id)}/update`), {
            headers: { Authorization: accessToken },
            data: {
                ...originalSettings,
                feeds: { ...originalSettings.feeds, saved: enabled },
            },
        })
    }

    try {
        const settingsResponse = await page.request.get(apiUrl("/api/settings/default"), {
            headers: { Authorization: accessToken },
        })
        expect(settingsResponse.ok()).toBe(true)
        originalSettings = await settingsResponse.json() as AppSettings

        const enableResponse = await updateSavedFeeds(true)
        expect(enableResponse.ok()).toBe(true)

        await page.goto("/admin/settings")
        await page.getByRole("button", { name: "Feeds", exact: true }).click()
        const savedFeedsToggle = page.getByRole("checkbox", { name: "saved feeds", exact: true })
        await expect(savedFeedsToggle).toBeChecked()
        await page.locator("label.toggle").filter({ has: savedFeedsToggle }).click()
        await expect(savedFeedsToggle).not.toBeChecked()
        const updateResponsePromise = page.waitForResponse(response => {
            const url = new URL(response.url())
            return url.pathname.startsWith("/api/admin/settings/")
                && url.pathname.endsWith("/update")
                && response.request().method() === "POST"
        })
        await page.getByRole("button", { name: /Save/ }).click()
        const updateResponse = await updateResponsePromise
        expect(updateResponse.ok()).toBe(true)
        await expect(page.locator(".hint.success")).toBeVisible()

        await page.goto("/feed/home")
        await expect(page.getByRole("button", { name: "Your Feeds", exact: true })).toHaveCount(0)
    }
    finally {
        if (originalSettings) {
            const restoreResponse = await updateSavedFeeds(originalSettings.feeds.saved)
            expect(restoreResponse.ok()).toBe(true)
            await page.goto("/feed/home")
            if (originalSettings.feeds.saved) {
                await expect(page.getByRole("button", { name: "Your Feeds", exact: true })).toBeVisible()
            }
        }
    }
})

test("prompts visitors to sign in and opens each publishing editor for members", async ({ authenticatedSession, page, exampleServer, browser, baseURL, apiUrl }) => {
    const headers = { Authorization: authenticatedSession.accessToken }
    const settingsResponse = await page.request.get(apiUrl("/api/settings/default"), { headers })
    expect(settingsResponse.ok()).toBe(true)
    const original = await settingsResponse.json() as AppSettings
    const updateSettings = async (data: AppSettings) => {
        const response = await page.request.post(apiUrl(`/api/admin/settings/${extractId(original.id)}/update`), { headers, data })
        expect(response.ok()).toBe(true)
    }

    const enabled = {
        ...original,
        admin: { ...original.admin, setup: true },
        feeds: { ...original.feeds, posts: true, links: true, threads: true, images: true, audio: true },
        posts: { ...original.posts, enabled: true },
        links: { ...original.links, enabled: true },
        threads: { ...original.threads, enabled: true },
        publications: { ...original.publications, enabled: false },
        media: {
            ...original.media,
            images: { ...original.media.images, enabled: true },
            gallery: { ...original.media.gallery, enabled: true },
            audio: { ...original.media.audio, enabled: true },
        },
    }
    await seedBrowserSession(page, exampleServer.users.threadAuthor)
    const guest = await browser.newPage({ baseURL })
    const signInHint = guest.getByText("Sign in to submit content.", { exact: true })
    try {
        await updateSettings(enabled)
        for (const [feed, editor, action] of [
            ["posts", "post", "Submit"],
            ["threads", "thread", "Submit"],
            ["links", "link", "Submit"],
            ["gallery", "image", "Submit"],
            ["recordings", "recording", "Upload"],
        ]) {
            const path = `/feed/${feed}`
            await guest.goto(path)
            const button = guest.getByRole("button", { name: action, exact: true })
            await expect(button).toBeVisible()
            await expect(signInHint).toHaveCount(0)
            await button.click()
            await expect(signInHint).toBeVisible()
            await expect(guest).toHaveURL(new URL(path, baseURL).toString())

            await page.goto(path)
            await page.getByRole("button", { name: action, exact: true }).click()
            await expect(page).toHaveURL(new URL(`/editor/${editor}`, baseURL).toString())
            await expect(page.locator(".editor-stage .editor.form")).toBeVisible()
        }

        for (const disabled of [
            { ...enabled, threads: { ...enabled.threads, enabled: false } },
            { ...enabled, publications: { ...enabled.publications, enabled: true, feed: true, threads: { enabled: false } } },
        ]) {
            await updateSettings(disabled)
            for (const viewer of [guest, page]) {
                await viewer.goto("/feed/threads")
                await expect(viewer).toHaveURL(/\/feed\/threads$/)
                await expect(viewer.getByRole("button", { name: "Hot", exact: true })).toBeVisible()
                await expect(viewer.getByRole("button", { name: "Submit", exact: true })).toHaveCount(0)
                await expect(viewer.getByText("Sign in to submit content.", { exact: true })).toHaveCount(0)
            }
        }
    }
    finally {
        try {
            await updateSettings(original)
        }
        finally {
            await guest.close()
        }
    }
})
