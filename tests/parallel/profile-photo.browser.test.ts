import { expect, test } from "../utils/browser-fixtures"

test("uploads and clears an account photo without discarding unsaved profile edits", async ({ authenticatedPage: page, authenticatedSession }) => {
    const photoId = "media:account-photo"
    const imageFixture = "public/images/surrealdb-icon.png"
    let photo: string | undefined
    await page.route(url => url.pathname === "/api/profile", route => route.fulfill({
        json: { ...authenticatedSession.user, photo, link: "https://saved.example.invalid" },
    }))
    await page.route(url => url.pathname === "/api/image/upload", route => route.fulfill({
        json: { media: { id: photoId }, tokens: 0 },
    }))
    await page.route(url => url.pathname === "/api/profile/photo", route => {
        const request = route.request()
        expect(request.method()).toBe("PUT")
        expect(request.postDataJSON()).toEqual({ photo: photoId })
        photo = photoId
        return route.fulfill({ json: true })
    })
    await page.route(url => url.pathname === "/api/profile/photo/clear", route => {
        expect(route.request().method()).toBe("POST")
        photo = undefined
        return route.fulfill({ json: true })
    })
    await page.route("**/cdn/image/account-photo", route => route.fulfill({ path: imageFixture }))

    await page.goto("/profile/account")
    const image = page.locator("figure.is-64x64 img")
    const link = page.locator(".field").filter({ has: page.getByText("Link", { exact: true }) }).getByRole("textbox")
    const draftLink = "https://draft.example.invalid"
    await expect(image).toHaveAttribute("src", /placeholders\/64x64\.png$/)
    await link.fill(draftLink)
    const chooser = page.waitForEvent("filechooser")
    await page.getByRole("button", { name: "Upload Photo" }).click()
    await (await chooser).setFiles(imageFixture)
    const uploader = page.getByRole("dialog", { name: "Media Uploader" })
    await expect(image).toHaveAttribute("src", /placeholders\/64x64\.png$/)
    await uploader.getByRole("button", { name: "Upload", exact: true }).click()
    await expect(uploader).toBeHidden()
    await expect(image).toHaveAttribute("src", "/cdn/image/account-photo")
    await expect(page.getByRole("button", { name: "Remove Photo" })).toBeEnabled()
    await expect(link).toHaveValue(draftLink)

    await page.getByRole("button", { name: "Remove Photo" }).click()
    await expect(image).toHaveAttribute("src", /placeholders\/64x64\.png$/)
    await expect(link).toHaveValue(draftLink)
})
