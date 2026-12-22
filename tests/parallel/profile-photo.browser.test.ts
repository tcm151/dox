import { expect, seedBrowserProfiles, seedBrowserSession, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

const imageFixture = "public/images/surrealdb-icon.png"
const isImageUpload = (url: URL) => url.pathname === "/api/image/upload"

test("shows saved photos and falls back after clearing user and topic previews", async ({ page, authenticatedSession, apiUrl, databaseQuery }) => {
    const suffix = uniqueTestId(12)
    const userId = `ProfilePhoto${suffix}`
    const topicId = `topicPhoto${suffix}`
    const userPhoto = `userPhoto${suffix}`
    const topicPhoto = `topicPhoto${suffix}`
    const headers = { Authorization: authenticatedSession.accessToken }
    const previews = [
        { path: `/user/${userId}`, name: userId, photo: userPhoto },
        { path: `/topic/${topicId}`, name: topicId, photo: topicPhoto },
    ]

    await page.route(url => previews.some(({ photo }) => url.pathname === `/cdn/image/${photo}`), route => route.fulfill({ path: imageFixture }))
    await page.route("https://bulma.io/assets/images/placeholders/64x64.png", route => route.fulfill({ path: imageFixture }))

    try {
        const setup = await databaseQuery(authenticatedSession.accessToken, `
            CREATE ONLY user:${userId} SET name = "${userId}";
            CREATE ONLY topic:${topicId};
            CREATE ONLY media:${userPhoto} SET user = user:${userId}, linked = user:${userId},
                category = "image", type = "png", origin = "https://example.invalid", tokens = 0, status = "active";
            CREATE ONLY media:${topicPhoto} SET user = ${authenticatedSession.user.id}, linked = topic:${topicId},
                category = "image", type = "png", origin = "https://example.invalid", tokens = 0, status = "active";
            UPDATE user:${userId} SET photo = media:${userPhoto};
            UPDATE topic:${topicId} SET photo = media:${topicPhoto};
        `)
        expect(setup.ok(), await setup.text()).toBe(true)

        for (const { path, name, photo } of previews) {
            await page.goto(path)
            const preview = page.locator("article.box").filter({ has: page.getByRole("heading", { name, exact: true, level: 2 }) })
            await expect(preview.locator("figure.is-64x64 img")).toHaveAttribute("src", `/cdn/image/${photo}`)
        }

        const clearUser = await databaseQuery(authenticatedSession.accessToken, `UPDATE user:${userId} UNSET photo;`)
        expect(clearUser.ok(), await clearUser.text()).toBe(true)
        const clearTopic = await page.request.post(apiUrl(`/api/topic/${topicId}/photo/clear`), { headers })
        expect(clearTopic.ok(), await clearTopic.text()).toBe(true)

        for (const { path, name } of previews) {
            await page.goto(path)
            const preview = page.locator("article.box").filter({ has: page.getByRole("heading", { name, exact: true, level: 2 }) })
            await expect(preview.locator("figure.is-64x64 img")).toHaveAttribute("src", /placeholders\/64x64\.png$/)
        }
    }
    finally {
        const cleanup = await databaseQuery(authenticatedSession.accessToken, `
            DELETE media:${userPhoto};
            DELETE media:${topicPhoto};
            DELETE topic:${topicId};
            DELETE user:${userId};
        `)
        expect(cleanup.ok(), await cleanup.text()).toBe(true)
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
    const image = page.locator("figure.is-64x64 img")
    const link = page.locator(".field").filter({ has: page.getByText("Link", { exact: true }) }).getByRole("textbox")
    const draftLink = "https://draft.example.invalid"
    await expect(image).toHaveAttribute("src", /placeholders\/64x64\.png$/)
    const initialProfileRefreshes = profileRefreshes
    await link.fill(draftLink)
    const chooser = page.waitForEvent("filechooser")
    await page.getByRole("button", { name: "Upload Photo", exact: true }).click()
    await (await chooser).setFiles(imageFixture)
    const uploader = page.getByRole("dialog", { name: "Media Uploader" })
    await expect(image).toHaveAttribute("src", /placeholders\/64x64\.png$/)
    await uploader.getByRole("button", { name: "Upload", exact: true }).click()
    await expect(uploader).toBeHidden()
    await expect(image).toHaveAttribute("src", "/cdn/image/account-photo")
    await expect(page.getByRole("button", { name: "Remove Photo", exact: true })).toBeEnabled()
    await expect(link).toHaveValue(draftLink)

    await page.getByRole("button", { name: "Remove Photo", exact: true }).click()
    await expect(image).toHaveAttribute("src", /placeholders\/64x64\.png$/)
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
        await expect(page.locator("figure.is-64x64 img")).toHaveAttribute("src", /placeholders\/64x64\.png$/)
    }
    finally {
        releaseUpload()
        await otherTab.close()
    }
})
