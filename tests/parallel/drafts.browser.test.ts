import { extractId } from "../../shared/utils/records"
import type { CreateDraftRequest } from "../../shared/types/requests"
import { expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

test("lists typed drafts and resumes each in its matching editor", async ({ authenticatedPage: page, authenticatedSession, apiUrl }) => {
    test.setTimeout(60_000)

    const marker = uniqueTestId()
    const postTitle = `PostDraft${marker}${"W".repeat(80)}`
    const threadSummary = `ThreadDraft${marker}${"W".repeat(80)}`
    const desktop = { width: 1280, height: 800 }
    const cases: Array<{
        typeLabel: string
        editorPath: string
        title: string
        request: CreateDraftRequest
        fieldSelector: string
        fieldValue: string
    }> = [
        {
            typeLabel: "Post",
            editorPath: "post",
            title: postTitle,
            request: {
                type: "post",
                title: postTitle,
                content: `Post content ${marker}`,
                topics: [],
                images: [],
            },
            fieldSelector: ".editor.form textarea",
            fieldValue: `Post content ${marker}`,
        },
        {
            typeLabel: "Link",
            editorPath: "link",
            title: `Link draft ${marker}`,
            request: {
                type: "link",
                title: `Link draft ${marker}`,
                description: `Link description ${marker}`,
                url: `https://example.invalid/${marker}`,
                topics: [],
            },
            fieldSelector: "#link-url",
            fieldValue: `https://example.invalid/${marker}`,
        },
        {
            typeLabel: "Thread",
            editorPath: "thread",
            title: threadSummary,
            request: {
                type: "thread",
                content: threadSummary,
                topics: [],
                images: [],
            },
            fieldSelector: ".editor.form textarea",
            fieldValue: threadSummary,
        },
        {
            typeLabel: "Gallery",
            editorPath: "image",
            title: `Gallery draft ${marker}`,
            request: {
                type: "gallery",
                title: `Gallery draft ${marker}`,
                description: `Gallery description ${marker}`,
                topics: [],
                images: [],
            },
            fieldSelector: ".editor.form textarea",
            fieldValue: `Gallery description ${marker}`,
        },
        {
            typeLabel: "Recording",
            editorPath: "recording",
            title: `Recording draft ${marker}`,
            request: {
                type: "recording",
                title: `Recording draft ${marker}`,
                description: `Recording description ${marker}`,
                topics: [],
            },
            fieldSelector: ".editor.form textarea",
            fieldValue: `Recording description ${marker}`,
        },
    ]
    const draftIds: string[] = []
    let deletedDraftId: string | undefined

    try {
        for (const draftCase of cases) {
            const response = await page.request.post(apiUrl("/api/profile/drafts/add"), {
                headers: { Authorization: authenticatedSession.accessToken },
                data: draftCase.request,
            })
            expect(response.ok(), await response.text()).toBe(true)
            const created = await response.json() as { id: string }
            const id = extractId(created.id)
            if (!id) throw new Error(`${draftCase.typeLabel} draft creation returned an invalid ID.`)
            draftIds.push(id)
        }

        await page.goto("/editor/drafts")
        const list = page.getByRole("list", { name: "Drafts" })
        const rowFor = (title: string) => list.locator("li").filter({ has: page.getByRole("heading", { name: title, exact: true }) })
        const postRow = rowFor(postTitle)
        const threadRow = rowFor(threadSummary)
        await expect(threadRow).toBeVisible()

        for (const width of [desktop.width, 400, 390]) {
            await page.setViewportSize({ width, height: desktop.height })
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
            for (const [row, type] of [[postRow, "Post"], [threadRow, "Thread"]] as const) {
                await row.scrollIntoViewIfNeeded()
                await expect(row.getByRole("button", { name: "Edit", exact: true })).toBeInViewport({ ratio: 0.99 })
                await expect(row.getByRole("button", { name: `Delete ${type} Draft` })).toBeInViewport({ ratio: 0.99 })
            }
        }

        for (const [index, draftCase] of cases.entries()) {
            const id = draftIds[index]
            if (!id) throw new Error(`${draftCase.typeLabel} draft has no saved ID.`)

            const row = rowFor(draftCase.title)
            await expect(row.getByText(draftCase.typeLabel, { exact: true })).toBeVisible()
            await row.getByRole("button", { name: "Edit" }).click()
            await expect(page).toHaveURL(new RegExp(`/editor/${draftCase.editorPath}\\?draft=${id}$`))
            await expect(page.locator(draftCase.fieldSelector)).toHaveValue(draftCase.fieldValue)
            if (draftCase.typeLabel === "Post") {
                await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue(postTitle)
            }

            const updateResponse = page.waitForResponse(response =>
                new URL(response.url()).pathname === `/api/profile/drafts/${id}/update`
                && response.request().method() === "POST",
            )
            await page.keyboard.press("Control+s")
            expect((await updateResponse).ok()).toBe(true)

            if (index < cases.length - 1) await page.goto("/editor/drafts")
            if (draftCase.typeLabel === "Post") {
                const deleteResponse = page.waitForResponse(response =>
                    new URL(response.url()).pathname === `/api/profile/drafts/${id}/delete`
                    && response.request().method() === "POST",
                )
                await postRow.getByRole("button", { name: "Delete Post Draft" }).click()
                expect((await deleteResponse).ok()).toBe(true)
                deletedDraftId = id
                await expect(postRow).toHaveCount(0)
                await expect(threadRow).toBeVisible()
                await page.setViewportSize(desktop)
            }
        }
    }
    finally {
        for (const id of draftIds) {
            if (id === deletedDraftId) continue
            const response = await page.request.post(apiUrl(`/api/profile/drafts/${id}/delete`), {
                headers: { Authorization: authenticatedSession.accessToken },
            })
            expect(response.ok(), await response.text()).toBe(true)
        }
    }
})
