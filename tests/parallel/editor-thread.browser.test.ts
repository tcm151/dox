import { expect, test } from "../utils/browser-fixtures"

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
    await expect(uploader.getByRole("button", { name: "Upload 4 files" })).toBeVisible()
    let uploads = 0
    page.on("request", request => {
        if (new URL(request.url()).pathname === "/api/image/upload") uploads++
    })
    await uploader.getByRole("button", { name: "Upload 4 files" }).click()
    await expect(page.getByText("Threads can have at most 3 images.")).toBeVisible()
    await expect(uploader).toBeVisible()
    expect(uploads).toBe(0)
})

test("rejects thread submission when previously uploaded images exceed the limit", async ({ authenticatedPage: page }) => {
    await page.addInitScript(() => {
        sessionStorage.setItem("editorImages", JSON.stringify(Array.from({ length: 4 }, (_, index) => ({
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
    await expect(page.getByText("Threads can have at most 3 images.")).toBeVisible()
    expect(submissions).toBe(0)
})
