import { randomUUID } from "node:crypto"
import { readAdminSession, expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

test("shows a non-destructive message when audio playback fails", async ({ authenticatedPage: page, databaseQuery }) => {
    const suffix = `browserPlayback${randomUUID().replaceAll("-", "")}`
    const mediaId = `media:${suffix}`
    const recordingId = `recording:${suffix}`
    const topicId = `topic:${suffix}`
    const adminSession = await readAdminSession()
    let recordingCreated = false

    async function queryDatabase(query: string) {
        const response = await databaseQuery(adminSession.accessToken, query)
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
        await expect(playbackError).toBeVisible()
        await expect(playbackError).toContainText(/audio/i)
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

// test("rejects a short recording title in the editor and saves the correction", async ({ authenticatedPage: page, authenticatedSession, databaseQuery, exampleData }) => {
//     const id = `recordingEdit${uniqueTestId()}`
//     const editPath = `/api/recording/${id}/edit`
//     const { accessToken, user } = authenticatedSession
//     const [topic] = exampleData.topics
//     if (!topic) throw new Error("Missing topic fixture.")

//     const created = await databaseQuery(accessToken, `
//         CREATE ONLY recording:${id} SET user = ${user.id}, title = "Original recording", topics = [${topic}];
//     `)
//     expect(created.ok(), await created.text()).toBe(true)

//     try {
//         let edits = 0
//         page.on("request", request => {
//             if (request.method() === "POST" && new URL(request.url()).pathname === editPath) edits++
//         })

//         await page.goto(`/recording/${id}`)
//         await page.getByRole("button", { name: "Options", exact: true }).click()
//         await page.getByRole("button", { name: "Edit", exact: true }).click()
//         const title = page.getByRole("textbox", { name: "Recording title" })
//         const save = page.getByRole("button", { name: "Save", exact: true })

//         await title.fill("  x  ")
//         await save.click()
//         await expect(page.getByText(/Title must be at least 4 characters/)).toBeVisible()
//         expect(edits).toBe(0)

//         await title.fill("  Updated recording  ")
//         await save.click()
//         await expect(page.getByRole("heading", { name: "Updated recording", exact: true })).toBeVisible()
//         expect(edits).toBe(1)
//     }
//     finally {
//         const removed = await databaseQuery(accessToken, `DELETE recording:${id};`)
//         expect(removed.ok(), await removed.text()).toBe(true)
//     }
// })
