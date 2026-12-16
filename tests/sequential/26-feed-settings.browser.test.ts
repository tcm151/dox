import type { AppSettings } from "../../shared/types"
import { extractId } from "../../shared/utils/records"
import { expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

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
        await expect(page.getByText("Settings saved successfully.", { exact: true })).toBeVisible()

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
