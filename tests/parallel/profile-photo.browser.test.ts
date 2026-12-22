import { expect, seedBrowserProfiles, seedBrowserSession, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"
import type { Image } from "../../shared/types"
import { extractId } from "../../shared/utils/records"

const imageFixture = "public/images/surrealdb-icon.png"
const isImageUpload = (url: URL) => url.pathname === "/api/image/upload"

test("shows public profile photos and falls back when a photo is missing", async ({ page, authenticatedSession, apiUrl, databaseQuery }) => {
    const suffix = uniqueTestId(12)
    const userId = `ProfilePhoto${suffix}`
    const topicId = `topicPhoto${suffix}`
    const headers = { Authorization: authenticatedSession.accessToken }
    let topicPhoto: string | undefined

    const previewPhoto = (name: string) => page.locator("article.box")
        .filter({ has: page.getByRole("heading", { name, exact: true, level: 2 }) })
        .locator("figure.is-64x64")

    try {
        const setup = await databaseQuery(authenticatedSession.accessToken, `
            CREATE ONLY user:${userId} SET name = "${userId}";
            CREATE ONLY topic:${topicId};
        `)
        expect(setup.ok(), await setup.text()).toBe(true)

        await page.goto(`/user/${userId}`)
        await expect(previewPhoto(userId).locator(".profile-photo-placeholder")).toBeVisible()

        const png = await page.evaluate(() => {
            const canvas = document.createElement("canvas")
            canvas.width = canvas.height = 8
            return canvas.toDataURL("image/png").slice("data:image/png;base64,".length)
        })
        const topicPhotoEndpoint = `/api/topic/${topicId}/photo`
        const upload = await page.request.post(apiUrl(`/api/image/upload?linked=topic:${topicId}`), {
            headers,
            multipart: {
                file: { name: "topic-photo.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") },
            },
        })
        expect(upload.ok(), await upload.text()).toBe(true)
        const { media } = await upload.json() as { media: Image }
        topicPhoto = extractId(media.id)
        if (!topicPhoto) throw new Error("The topic photo upload did not return an image ID.")
        const saveTopic = await page.request.put(apiUrl(topicPhotoEndpoint), { headers, data: { photo: media.id } })
        expect(saveTopic.ok(), await saveTopic.text()).toBe(true)

        const topicPhotoUrl = `/cdn/image/${topicPhoto}`
        const photo = previewPhoto(topicId)
        const image = photo.locator("img")
        const placeholder = photo.locator(".profile-photo-placeholder")
        await page.goto(`/topic/${topicId}`)
        await expect(image).toHaveAttribute("src", topicPhotoUrl)
        await expect.poll(() => image.evaluate(element =>
            element instanceof HTMLImageElement && element.naturalWidth > 0,
        )).toBe(true)

        const unavailablePhoto = (url: URL) => url.pathname === topicPhotoUrl
        await page.route(unavailablePhoto, route => route.fulfill({ status: 404 }))
        await page.reload()
        await expect(placeholder).toBeVisible()
        await page.unroute(unavailablePhoto)

        const clearTopic = await page.request.post(apiUrl(`${topicPhotoEndpoint}/clear`), { headers })
        expect(clearTopic.ok(), await clearTopic.text()).toBe(true)
        await page.reload()
        await expect(placeholder).toBeVisible()
    }
    finally {
        const cleanup = await databaseQuery(authenticatedSession.accessToken, `
            DELETE topic:${topicId};
            DELETE user:${userId};
        `)
        expect(cleanup.ok(), await cleanup.text()).toBe(true)
        if (topicPhoto) {
            const remove = await page.request.post(apiUrl(`/api/media/${topicPhoto}/delete`), { headers })
            expect(remove.ok(), await remove.text()).toBe(true)
        }
    }
})

test("uploads and clears an account photo without discarding unsaved profile edits", async ({ authenticatedPage: page, authenticatedSession }) => {
    const photoId = "media:account-photo"
    let profileRefreshes = 0
    await page.route(url => url.pathname === "/api/profile", async route => {
        profileRefreshes++
        await route.continue()
    })
    await page.route(isImageUpload, route => {
        expect(new URL(route.request().url()).searchParams.get("linked")).toBe(authenticatedSession.user.id)
        return route.fulfill({ json: { media: { id: photoId }, tokens: 0 } })
    })
    await page.route(url => url.pathname === "/api/profile/photo", route => {
        const request = route.request()
        expect(request.method()).toBe("PUT")
        expect(request.postDataJSON()).toEqual({ photo: photoId })
        return route.fulfill({ json: true })
    })
    await page.route(url => url.pathname === "/api/profile/photo/clear", route => {
        expect(route.request().method()).toBe("POST")
        return route.fulfill({ json: true })
    })
    await page.route("**/cdn/image/account-photo", route => route.fulfill({ path: imageFixture }))

    await page.goto("/profile/account")
    const photo = page.locator("figure.is-64x64")
    const placeholder = photo.locator(".profile-photo-placeholder")
    const link = page.locator(".field").filter({ has: page.getByText("Link", { exact: true }) }).getByRole("textbox")
    const draftLink = "https://draft.example.invalid"
    await expect(placeholder).toBeVisible()
    const initialProfileRefreshes = profileRefreshes
    await link.fill(draftLink)
    const chooser = page.waitForEvent("filechooser")
    await page.getByRole("button", { name: "Upload Photo", exact: true }).click()
    await (await chooser).setFiles(imageFixture)
    const uploader = page.getByRole("dialog", { name: "Media Uploader" })
    await expect(placeholder).toBeVisible()
    await uploader.getByRole("button", { name: "Upload", exact: true }).click()
    await expect(uploader).toBeHidden()
    await expect(photo.locator("img")).toHaveAttribute("src", "/cdn/image/account-photo")
    await expect(page.getByRole("button", { name: "Remove Photo", exact: true })).toBeEnabled()
    await expect(link).toHaveValue(draftLink)

    await page.getByRole("button", { name: "Remove Photo", exact: true }).click()
    await expect(placeholder).toBeVisible()
    await expect(link).toHaveValue(draftLink)
    expect(profileRefreshes).toBe(initialProfileRefreshes)
})

test("confirms a local account switch only when the profile has unsaved edits", async ({ authenticatedPage: page, authenticatedSession, exampleServer }) => {
    const other = exampleServer.users.sampleUser04
    if (!other) throw new Error("Missing alternate profile fixture.")
    await seedBrowserProfiles(page, [authenticatedSession, other])

    await page.goto("/profile/account")
    const navProfile = page.locator("nav").getByRole("link", { name: /^Profile / })
    const profiles = page.getByRole("dialog", { name: "Profiles" })
    const link = page.locator(".field").filter({ has: page.getByText("Link", { exact: true }) }).getByRole("textbox")
    const draftLink = "https://unsaved.example.invalid"
    await link.fill(draftLink)
    await navProfile.click({ button: "right" })
    await profiles.getByRole("button", { name: other.user.name, exact: true }).click()

    const confirmation = page.getByRole("dialog", { name: "Discard Unsaved Changes?" })
    await confirmation.getByRole("button", { name: "No", exact: true }).click()
    await expect(navProfile).toHaveAccessibleName(`Profile ${authenticatedSession.user.name}`)
    await expect(link).toHaveValue(draftLink)

    await profiles.getByRole("button", { name: other.user.name, exact: true }).click()
    await confirmation.getByRole("button", { name: "Yes", exact: true }).click()
    await expect(navProfile).toHaveAccessibleName(`Profile ${other.user.name}`)
    await expect(link).toHaveValue(other.user.link ?? "")

    await navProfile.click({ button: "right" })
    await profiles.getByRole("button", { name: authenticatedSession.user.name, exact: true }).click()
    await expect(navProfile).toHaveAccessibleName(`Profile ${authenticatedSession.user.name}`)
    await expect(confirmation).toBeHidden()
    await expect(link).not.toHaveValue(draftLink)
})

test("locks local switching during an upload and completes the save as the original account after a switch in another tab", async ({ authenticatedPage: page, authenticatedSession, exampleServer }) => {
    const other = exampleServer.users.sampleUser04
    if (!other) throw new Error("Missing alternate profile fixture.")
    await seedBrowserProfiles(page, [authenticatedSession, other])

    const photoId = "media:account-switch-photo"
    let releaseUpload!: () => void
    const uploadGate = new Promise<void>(resolve => { releaseUpload = resolve })
    await page.route(isImageUpload, async route => {
        await uploadGate
        await route.fulfill({ json: { media: { id: photoId }, tokens: 0 } })
    })
    await page.route("**/api/profile/photo", route => route.fulfill({ json: true }))

    const otherTab = await page.context().newPage()
    try {
        await page.goto("/profile/account")
        const navProfile = page.locator("nav").getByRole("link", { name: /^Profile / })
        await expect(navProfile).toHaveAccessibleName(`Profile ${authenticatedSession.user.name}`)
        await seedBrowserSession(otherTab, authenticatedSession)
        await otherTab.goto("/feed/search")

        const link = page.locator(".field").filter({ has: page.getByText("Link", { exact: true }) }).getByRole("textbox")
        await link.fill("https://original-account-draft.example.invalid")
        const chooser = page.waitForEvent("filechooser")
        await page.getByRole("button", { name: "Upload Photo", exact: true }).click()
        await (await chooser).setFiles(imageFixture)
        const uploader = page.getByRole("dialog", { name: "Media Uploader" })
        const [upload] = await Promise.all([
            page.waitForRequest(request => isImageUpload(new URL(request.url()))),
            uploader.getByRole("button", { name: "Upload", exact: true }).click(),
        ])
        expect((await upload.allHeaders()).authorization).toBe(authenticatedSession.accessToken)

        const otherNavProfile = otherTab.locator("nav").getByRole("link", { name: /^Profile / })
        await otherNavProfile.click({ button: "right" })
        await otherTab.getByRole("dialog", { name: "Profiles" }).getByRole("button", { name: other.user.name, exact: true }).click()
        await expect(navProfile).toHaveAccessibleName(`Profile ${other.user.name}`)
        await expect(uploader).toBeHidden()
        await expect(link).toHaveValue(other.user.link ?? "")

        await navProfile.click({ button: "right" })
        const profiles = page.getByRole("dialog", { name: "Profiles" })
        const originalAccount = profiles.getByRole("button", { name: authenticatedSession.user.name, exact: true })
        const newLogin = profiles.getByRole("button", { name: "New Login", exact: true })
        await expect(originalAccount).toBeDisabled()
        await expect(newLogin).toBeDisabled()

        const saveRequest = page.waitForRequest("**/api/profile/photo")
        releaseUpload()
        const request = await saveRequest
        expect((await request.allHeaders()).authorization).toBe(authenticatedSession.accessToken)
        expect(request.postDataJSON()).toEqual({ photo: photoId })
        await expect(originalAccount).toBeEnabled()
        await expect(newLogin).toBeEnabled()
        await expect(page.locator("figure.is-64x64 .profile-photo-placeholder")).toBeVisible()
    }
    finally {
        releaseUpload()
        await otherTab.close()
    }
})
