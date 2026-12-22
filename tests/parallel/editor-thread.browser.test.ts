import { expect, test } from "../utils/browser-fixtures"

test("fits a tall image without resizing or scrolling the uploader", async ({ authenticatedPage: page }) => {
    await page.setViewportSize({ width: 800, height: 1100 })
    await page.goto("/editor/thread")
    const images = await page.evaluate(() => {
        const canvas = document.createElement("canvas")
        canvas.width = 160
        return [160, 2400].map(height => {
            canvas.height = height
            return canvas.toDataURL("image/png").slice("data:image/png;base64,".length)
        })
    })
    const chooser = page.waitForEvent("filechooser")
    await page.getByRole("button", { name: "Upload", exact: true }).click()
    await (await chooser).setFiles(images.map((data, index) => ({
        name: `preview-${index}.png`,
        mimeType: "image/png",
        buffer: Buffer.from(data, "base64"),
    })))

    const uploader = page.getByRole("dialog", { name: "Media Uploader" })
    const preview = uploader.locator(".preview img")
    const pane = uploader.locator(".window-slot")
    const frameSize = () => uploader.locator(".window").evaluate(element => ({
        width: element.clientWidth,
        height: element.clientHeight,
    }))
    await expect(preview).toHaveJSProperty("naturalHeight", 160)
    const originalSize = await frameSize()

    await uploader.getByRole("button", { name: "Remove Selected File" }).click()
    await expect(preview).toHaveJSProperty("naturalHeight", 2400)
    expect(await frameSize()).toEqual(originalSize)
    expect(await pane.evaluate(element => element.scrollHeight - element.clientHeight)).toBe(0)
    await expect(preview).toBeInViewport({ ratio: 1 })
    await expect(uploader.getByRole("button", { name: "Upload", exact: true })).toBeInViewport({ ratio: 1 })
})

test("rejects a thread image selection above the configured limit before upload", async ({ authenticatedPage: page }) => {
    await page.goto("/editor/thread")
    const chooserPromise = page.waitForEvent("filechooser")
    await page.getByRole("button", { name: "Upload", exact: true }).click()
    const chooser = await chooserPromise
    await chooser.setFiles(Array.from({ length: 4 }, (_, index) => ({
        name: `thread-limit-${index}.png`,
        mimeType: "image/png",
        buffer: Buffer.from("not uploaded"),
    })))
    const uploader = page.getByRole("dialog")
    await expect(uploader.getByRole("status")).toContainText(/\b4\s*\/\s*3\b/)
    await expect(uploader.getByRole("button", { name: "Upload", exact: true })).toBeVisible()
    let uploads = 0
    page.on("request", request => {
        if (new URL(request.url()).pathname === "/api/image/upload") uploads++
    })
    await uploader.getByRole("button", { name: "Upload", exact: true }).click()
    await expect(page.locator(".hint.warning").filter({ hasText: /\b3 images\b/i })).toBeVisible()
    await expect(uploader).toBeVisible()
    expect(uploads).toBe(0)
})

test("allows trimming an over-limit thread image selection to the remaining capacity", async ({ authenticatedPage: page }) => {
    let uploads = 0
    await page.route("**/api/image/upload", async (route) => {
        uploads++
        await route.fulfill({
            status: 200,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                media: {
                    id: `media:threadSelection${uploads}`,
                    name: `Uploaded image ${uploads}`,
                    url: "/images/surrealdb-icon.png",
                    description: "",
                    tokens: 0,
                },
                tokens: 0,
            }),
        })
    })
    await page.addInitScript(() => {
        sessionStorage.setItem("editorImages:thread", JSON.stringify(Array.from({ length: 2 }, (_, index) => ({
            id: `media:existing${index}`,
            name: `Existing ${index}`,
            url: "/images/surrealdb-icon.png",
        }))))
    })

    await page.goto("/editor/thread")
    const chooserPromise = page.waitForEvent("filechooser")
    await page.getByRole("button", { name: "Upload", exact: true }).click()
    const chooser = await chooserPromise
    await chooser.setFiles(Array.from({ length: 2 }, (_, index) => ({
        name: `thread-trim-${index}.png`,
        mimeType: "image/png",
        buffer: Buffer.from("trim test"),
    })))

    const uploader = page.getByRole("dialog")
    const filename = uploader.locator(".form input")
    await expect(uploader.getByRole("status")).toContainText(/\b2\s*\/\s*1\b/)
    await expect(filename).toHaveValue("thread-trim-0.png")
    await uploader.getByRole("button", { name: "Remove Selected File" }).click()
    await expect(filename).toHaveValue("thread-trim-1.png")
    await expect(uploader.getByRole("button", { name: "Upload", exact: true })).toBeVisible()
    await expect(uploader.getByRole("status")).toContainText(/\b1\s*\/\s*1\b/)

    await uploader.getByRole("button", { name: "Upload", exact: true }).click()
    await expect(uploader).toBeHidden()
    expect(uploads).toBe(1)
    await expect(page.locator(".uploaded-images .slide")).toHaveCount(3)
})

test("uploads each selected image separately with its own description", async ({ authenticatedPage: page }) => {
    const uploadBodies: string[] = []
    let uploadCount = 0
    await page.route("**/api/image/upload", async (route) => {
        uploadBodies.push(route.request().postData() ?? "")
        uploadCount++
        await route.fulfill({
            status: 200,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                media: {
                    id: `media:threadPerImage${uploadCount}`,
                    name: `Uploaded image ${uploadCount}`,
                    url: "/images/surrealdb-icon.png",
                    description: "",
                    tokens: 0,
                },
                tokens: 0,
            }),
        })
    })

    await page.goto("/editor/thread")
    const chooserPromise = page.waitForEvent("filechooser")
    await page.getByRole("button", { name: "Upload", exact: true }).click()
    const chooser = await chooserPromise
    await chooser.setFiles([
        { name: "thread-per-image-1.png", mimeType: "image/png", buffer: Buffer.from("first image") },
        { name: "thread-per-image-2.png", mimeType: "image/png", buffer: Buffer.from("second image") },
    ])

    const uploader = page.getByRole("dialog")
    const description = uploader.getByRole("textbox", { name: "Description", exact: true })
    const filename = uploader.locator(".form input")
    const firstDescription = `${"\u{1F642}".repeat(127)}\nx`
    const secondDescription = "Second image description"

    await expect(filename).toHaveValue("thread-per-image-1.png")
    const overLimit = `${firstDescription}y`
    await description.evaluate((element, value) => {
        if (!(element instanceof HTMLTextAreaElement)) throw new Error("Missing image description textarea.")
        element.value = value
        element.dispatchEvent(new Event("input", { bubbles: true }))
    }, overLimit)
    await uploader.getByRole("button", { name: "Upload", exact: true }).click()
    await expect(page.getByText("Description must be no more than 256 characters.", { exact: true })).toBeVisible()
    await expect(description).toHaveValue(overLimit)
    expect(uploadBodies).toHaveLength(0)

    await description.fill(firstDescription)
    await uploader.getByRole("button", { name: "Upload", exact: true }).click()
    await expect.poll(() => uploadBodies.length).toBe(1)
    await expect(uploader).toBeVisible()
    await expect(filename).toHaveValue("thread-per-image-2.png")
    await expect(description).toHaveValue("")
    expect(uploadBodies[0]).toContain("thread-per-image-1.png")
    expect(uploadBodies[0]).toContain(firstDescription.replace("\n", "\r\n"))
    expect(uploadBodies[0]).not.toContain("thread-per-image-2.png")

    await description.fill(secondDescription)
    await uploader.getByRole("button", { name: "Upload", exact: true }).click()
    await expect(uploader).toBeHidden()
    expect(uploadBodies).toHaveLength(2)
    expect(uploadBodies[1]).toContain("thread-per-image-2.png")
    expect(uploadBodies[1]).toContain(secondDescription)
    expect(uploadBodies[1]).not.toContain("thread-per-image-1.png")
})

test("rejects thread submission when previously uploaded images exceed the limit", async ({ authenticatedPage: page }) => {
    await page.addInitScript(() => {
        sessionStorage.setItem("editorImages:thread", JSON.stringify(Array.from({ length: 4 }, (_, index) => ({
            id: `media:staged${index}`,
            name: `Staged ${index}`,
            url: "/images/surrealdb-icon.png",
        }))))
    })
    await page.goto("/editor/thread")
    await page.getByRole("textbox", { name: "Content" }).fill("A valid thread with too many staged images.")
    const topics = page.getByRole("searchbox", { name: "Topics" })
    await topics.fill("limitfixture")
    await topics.press("Enter")
    let submissions = 0
    page.on("request", request => {
        if (new URL(request.url()).pathname === "/api/thread/add") submissions++
    })
    await page.getByRole("button", { name: "Submit", exact: true }).click()
    await expect(page.locator(".hint.warning").filter({ hasText: /\b3 images\b/i })).toBeVisible()
    expect(submissions).toBe(0)
})

test("does not reuse staged Post images in the Thread editor", async ({ authenticatedPage: page }) => {
    await page.addInitScript(() => {
        sessionStorage.setItem("editorImages:post", JSON.stringify([{
            id: "media:stagedPostImage",
            name: "Staged Post image",
            url: "/images/surrealdb-icon.png",
        }]))
    })

    await page.goto("/editor/thread")
    await expect(page.locator(".uploaded-images .slide")).toHaveCount(0)
})
