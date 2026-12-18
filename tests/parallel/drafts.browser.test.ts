import { extractId } from "../../shared/utils/records"
import type { Draft } from "../../shared/types"
import type { CreateDraftRequest } from "../../shared/types/requests"
import { expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

test("keeps draft row actions in view beside long titles and fallback text", async ({ authenticatedPage: page, authenticatedSession }) => {
    const title = "A long draft title with spaces ".repeat(4).trim()
    const content = "UnbrokenDraftText".repeat(15)
    const common = {
        user: authenticatedSession.user.id,
        type: "post",
        time: "2026-01-01T00:00:00.000Z",
        tags: [],
        topics: [],
        images: [],
    } satisfies Omit<Draft, "id">
    await page.setViewportSize({ width: 390, height: 900 })
    await page.route(url => url.pathname === "/api/profile/drafts", route => route.fulfill({
        json: [
            { ...common, id: "draft:layout-title", title },
            { ...common, id: "draft:layout-fallback", content },
        ] satisfies Draft[],
    }))
    await page.goto("/editor/drafts")

    const list = page.getByRole("list", { name: "Drafts", exact: true })
    for (const width of [390, 400, 1280]) {
        await page.setViewportSize({ width, height: 900 })
        for (const text of [title, content]) {
            const heading = page.getByRole("heading", { name: text, exact: true })
            const row = list.getByRole("listitem").filter({ has: heading })
            await expect(heading).toBeVisible()
            await expect.poll(() => row.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0)
            await expect(row.getByRole("button", { name: "Edit", exact: true })).toBeInViewport({ ratio: 1 })
            await expect(row.getByRole("button", { name: "Delete Post Draft", exact: true })).toBeInViewport({ ratio: 1 })
        }
    }
})

test("lists typed drafts and resumes each in its matching editor", async ({ authenticatedPage: page, authenticatedSession, apiUrl }) => {
    test.setTimeout(60_000)

    const marker = uniqueTestId()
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
            title: `Post draft ${marker}`,
            request: {
                type: "post",
                title: `Post draft ${marker}`,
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
            title: `Thread draft ${marker}`,
            request: {
                type: "thread",
                content: `Thread draft ${marker}`,
                topics: [],
                images: [],
            },
            fieldSelector: ".editor.form textarea",
            fieldValue: `Thread draft ${marker}`,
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
        for (const [index, draftCase] of cases.entries()) {
            const id = draftIds[index]
            if (!id) throw new Error(`${draftCase.typeLabel} draft has no saved ID.`)

            const list = page.getByRole("list", { name: "Drafts" })
            const row = list.locator("li").filter({ hasText: draftCase.title })
            await expect(row.getByText(draftCase.typeLabel, { exact: true })).toBeVisible()
            await row.getByRole("button", { name: "Edit" }).click()
            await expect(page).toHaveURL(new RegExp(`/editor/${draftCase.editorPath}\\?draft=${id}$`))
            await expect(page.locator(draftCase.fieldSelector)).toHaveValue(draftCase.fieldValue)

            const updateResponse = page.waitForResponse(response =>
                new URL(response.url()).pathname === `/api/profile/drafts/${id}/update`
                && response.request().method() === "POST",
            )
            await page.keyboard.press("Control+s")
            expect((await updateResponse).ok()).toBe(true)

            if (index < cases.length - 1) await page.goto("/editor/drafts")
        }
    }
    finally {
        for (const id of draftIds) {
            const response = await page.request.post(apiUrl(`/api/profile/drafts/${id}/delete`), {
                headers: { Authorization: authenticatedSession.accessToken },
            })
            expect(response.ok(), await response.text()).toBe(true)
        }
    }
})
