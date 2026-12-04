import { randomUUID } from "node:crypto"
import { readAdminSession, expect, test } from "../utils/browser-fixtures"

test("shows a non-destructive message when audio playback fails", async ({ authenticatedPage: page }) => {
    const suffix = `browserPlayback${randomUUID().replaceAll("-", "")}`
    const mediaId = `media:${suffix}`
    const recordingId = `recording:${suffix}`
    const topicId = `topic:${suffix}`
    const adminSession = await readAdminSession()
    let recordingCreated = false

    async function queryDatabase(query: string) {
        const response = await page.request.post("/api/developer/database/query", {
            headers: { Authorization: adminSession.accessToken },
            data: { query },
        })
        expect(response.ok(), await response.text()).toBe(true)
    }

    try {
        await queryDatabase(`
            CREATE ONLY ${topicId} SET posts = [], threads = [];
            CREATE ONLY ${mediaId} SET
                user = ${adminSession.user.id},
                category = "audio",
                type = "mp3",
                origin = "https://example.invalid",
                tokens = 0,
                status = "active",
                description = "",
                visits = 1;
            CREATE ONLY ${recordingId} SET
                user = ${adminSession.user.id},
                media = ${mediaId},
                title = "Unavailable browser fixture",
                description = "The recording remains available for discussion.",
                topics = [${topicId}];
        `)
        recordingCreated = true

        await page.goto(`/recording/${suffix}`)

        const player = page.locator("audio")
        await expect(player).toBeVisible()
        await player.dispatchEvent("error")

        const playbackError = page.getByRole("status")
        await expect(playbackError).toContainText("Audio could not be played.")
        await expect(playbackError).toContainText("The recording and its discussion are still available.")
        await expect(page.getByRole("heading", { name: "Unavailable browser fixture", exact: true })).toBeVisible()
        await expect(page.getByRole("button", { name: "Comment" })).toBeVisible()
    }
    finally {
        if (recordingCreated) {
            const response = await page.request.post(`/api/recording/${suffix}/delete`, {
                headers: { Authorization: adminSession.accessToken },
            })
            expect(response.ok(), await response.text()).toBe(true)
        }
    }
})
