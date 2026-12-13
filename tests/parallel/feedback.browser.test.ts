import { expect, test } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

test("keeps feedback available after a failed submission and allows retry", async ({ authenticatedPage }) => {
    let attempts = 0
    let signalFirstRequest = () => {}
    let releaseFirstResponse = () => {}
    const firstRequestStarted = new Promise<void>(resolve => { signalFirstRequest = resolve })
    const firstResponseGate = new Promise<void>(resolve => { releaseFirstResponse = resolve })
    const submittedContent: string[] = []

    await authenticatedPage.route("**/api/feedback/submit", async (route) => {
        attempts += 1
        submittedContent.push(route.request().postDataJSON().content)

        if (attempts === 1) {
            signalFirstRequest()
            await firstResponseGate
            await route.fulfill({
                status: 500,
                contentType: "application/json",
                headers: { "x-request-id": "feedback-retry-request" },
                body: JSON.stringify({ statusCode: 500, statusMessage: "Temporary feedback failure" }),
            })
            return
        }

        await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({}),
        })
    })

    await authenticatedPage.goto("/contact")
    const content = `Retryable feedback ${uniqueTestId()}`
    const textarea = authenticatedPage.locator("textarea")
    const submit = authenticatedPage.getByRole("button", { name: "Submit" })

    await submit.click()
    await expect(authenticatedPage.locator(".hint.warning"))
        .toContainText("You can't submit nothing.")
    expect(attempts).toBe(0)

    await textarea.fill(content)
    await submit.click()
    await firstRequestStarted
    await expect(submit).toBeDisabled()
    await expect(textarea).toHaveValue(content)
    await submit.dispatchEvent("click")
    expect(attempts).toBe(1)

    releaseFirstResponse()
    await expect(submit).toBeEnabled()
    await expect(textarea).toHaveValue(content)
    const errorHint = authenticatedPage.locator(".hint.danger")
    await expect(errorHint).toBeVisible()
    await expect(errorHint.getByRole("link")).toHaveAttribute("href", /requestId=feedback-retry-request/)

    await submit.click()
    await expect(textarea).toHaveValue("")
    expect(attempts).toBe(2)
    expect(submittedContent).toEqual([content, content])
})

test("centers each hint when messages have different widths", async ({ authenticatedPage: page }) => {
    await page.clock.install()
    await page.route("**/api/feedback/submit", route => route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ statusCode: 500, statusMessage: "Simulated server failure" }),
    }))

    await page.goto("/contact")
    const textarea = page.locator("textarea")
    const submit = page.getByRole("button", { name: "Submit" })
    const hints = page.locator("aside.background .hint")
    const warningHint = page.locator("aside.background .hint.warning")
    const errorHint = page.locator("aside.background .hint.danger")

    await submit.click()
    await expect(hints).toHaveCount(1)
    await expect(warningHint).toContainText("You can't submit nothing.")

    await textarea.fill("Valid feedback message")
    await submit.click()
    await expect(hints).toHaveCount(2)
    await expect(errorHint).toBeVisible()

    const centerOffsets = await hints.evaluateAll(elements => {
        const aside = elements[0]?.closest("aside")
        if (!aside) throw new Error("Hints are not inside their overlay.")
        const bounds = aside.getBoundingClientRect()
        const center = bounds.left + bounds.width / 2
        return elements.map(element => {
            const hint = element.getBoundingClientRect()
            return Math.abs(hint.left + hint.width / 2 - center)
        })
    })
    for (const offset of centerOffsets) expect(offset).toBeLessThanOrEqual(1)
})
