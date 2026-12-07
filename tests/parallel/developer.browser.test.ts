import { expect, test, readAdminSession } from "../utils/browser-fixtures"
import { uniqueTestId } from "../utils/test-data"

test("shows safe developer diagnostics and a copyable support summary", async ({ authenticatedPage }) => {
    await authenticatedPage.goto("/developer/info")

    const info = authenticatedPage.locator(".developer-info")
    const table = info.getByRole("table", { name: "Developer diagnostics" })
    await expect(table).toBeVisible()
    await expect(info.getByRole("table")).toHaveCount(1)
    await expect(table.getByRole("columnheader")).toHaveCount(2)
    for (const cell of await table.locator("th, td").all()) {
        await expect(cell).toHaveCSS("text-align", "left")
    }

    const row = (label: string) => table.getByRole("row").filter({ hasText: label })
    for (const label of ["Version", "Base URL", "Mode", "Build date", "Git commit", "Git ref"]) {
        const rowValue = row(label)
        await expect(rowValue).toBeVisible()
        await expect(rowValue.getByRole("rowheader", { name: label, exact: true })).toBeVisible()
        if (label === "Mode") {
            await expect(rowValue).toContainText(/Development|Production/)
        }
        else if (label === "Base URL") {
            await expect(rowValue.getByRole("cell")).toHaveText(new URL(authenticatedPage.url()).origin)
        }
        else if (label === "Version") {
            await expect(rowValue.getByRole("cell")).not.toBeEmpty()
        }
        else {
            await expect(rowValue.getByRole("cell")).not.toBeEmpty()
        }
    }

    await expect(row("Version").getByRole("rowheader")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
    await expect(info).not.toContainText(/SMTP|password|database URL/i)

    await authenticatedPage.context().grantPermissions(["clipboard-read", "clipboard-write"])
    await info.getByRole("button", { name: "Copy Summary" }).click()
    await expect.poll(() => authenticatedPage.evaluate(() => navigator.clipboard.readText()))
        .toContain("ClassicForum support summary")
})

test.describe("developer payment checkout", () => {
    test("lists previous checkouts with explicit resume and retry actions", async ({ authenticatedPage: page }) => {
        const checkouts = [
            {
                id: "checkout:previous-open",
                user: "user:developer",
                provider: "stripe",
                providerCheckoutId: "cs_test_previous_open",
                mode: "payment",
                items: [{
                    name: "ClassicForum payment sandbox prototype",
                    price: 100,
                    quantity: 1,
                    currency: "cad",
                }],
                status: "open",
                total: 100,
                currency: "cad",
                createdAt: "2026-12-06T12:00:00.000Z",
                updatedAt: "2026-12-06T12:00:00.000Z",
            },
            {
                id: "checkout:previous-failed",
                user: "user:developer",
                provider: "stripe",
                mode: "subscription",
                items: [{
                    name: "ClassicForum monthly subscription sandbox prototype",
                    price: 100,
                    quantity: 1,
                    currency: "cad",
                    subscription: { interval: "month" },
                }],
                status: "failed",
                total: 100,
                currency: "cad",
                createdAt: "2026-12-06T11:00:00.000Z",
                updatedAt: "2026-12-06T11:00:00.000Z",
            },
        ]
        let checkoutActionRequest: unknown
        let checkoutActionPath: string | undefined
        await page.route(url => url.pathname === "/api/developer/payments/checkout" && url.search === "", async (route) => {
            if (route.request().method() === "GET") {
                await route.fulfill({ json: checkouts })
                return
            }
            await route.continue()
        })
        await page.route(
            url => url.pathname === "/api/developer/payments/checkout/resume" || url.pathname === "/api/developer/payments/checkout/retry",
            async (route) => {
                checkoutActionPath = new URL(route.request().url()).pathname
                checkoutActionRequest = route.request().postDataJSON()
                let checkoutUrl = "https://checkout.example.test/resumed"
                let mode = "payment"
                if (checkoutActionPath.endsWith("/retry")) {
                    checkoutUrl = "https://checkout.example.test/retried"
                    mode = "subscription"
                }
                await route.fulfill({
                    json: {
                        status: "redirect",
                        mode,
                        url: checkoutUrl,
                    },
                })
            },
        )
        await page.route("https://checkout.example.test/**", async route => {
            await route.fulfill({ contentType: "text/html", body: "Resumed Checkout" })
        })

        await page.goto("/developer/payments")

        const history = page.locator(".developer-payments ol")
        await expect(history.getByText("One-time sandbox payment")).toBeVisible()
        await expect(history.getByText("Monthly sandbox subscription")).toBeVisible()
        await expect(history.getByText("open", { exact: true })).toBeVisible()
        await expect(history.getByText("failed", { exact: true })).toBeVisible()
        await expect(history.getByRole("button", { name: "Retry checkout checkout:previous-failed" })).toBeVisible()

        await history.getByRole("button", { name: "Retry checkout checkout:previous-failed" }).click()

        expect(checkoutActionPath).toBe("/api/developer/payments/checkout/retry")
        expect(checkoutActionRequest).toEqual({ checkoutId: "checkout:previous-failed" })
        await expect(page).toHaveURL("https://checkout.example.test/retried")
        await expect(page.getByText("Resumed Checkout")).toBeVisible()

        await page.goto("/developer/payments")
        const resumedHistory = page.locator(".developer-payments ol")
        await resumedHistory.getByRole("button", { name: "Resume checkout checkout:previous-open" }).click()

        expect(checkoutActionPath).toBe("/api/developer/payments/checkout/resume")
        expect(checkoutActionRequest).toEqual({ checkoutId: "checkout:previous-open" })
        await expect(page).toHaveURL("https://checkout.example.test/resumed")
    })

    test("shows payment and subscription return status from checkout history", async ({ authenticatedPage: page }) => {
        const paymentCheckout = {
            id: "checkout:verified-payment",
            user: "user:developer",
            provider: "stripe",
            providerCheckoutId: "cs_test_payment",
            mode: "payment",
            items: [{
                name: "ClassicForum payment sandbox prototype",
                price: 100,
                quantity: 1,
                currency: "cad",
            }],
            status: "complete",
            total: 100,
            currency: "cad",
            createdAt: "2026-12-06T12:00:00.000Z",
            updatedAt: "2026-12-06T12:00:00.000Z",
        }
        const subscriptionCheckout = {
            ...paymentCheckout,
            id: "checkout:verified-subscription",
            providerCheckoutId: "cs_test_subscription",
            mode: "subscription",
        }
        await page.route(url => url.pathname === "/api/developer/payments/checkout" && url.search === "", async (route) => {
            if (route.request().method() === "GET") {
                await route.fulfill({ json: [paymentCheckout, subscriptionCheckout] })
                return
            }
            await route.continue()
        })

        await page.goto("/developer/payments?checkout=success&mode=payment&session_id=cs_test_payment")

        const paymentsPage = page.locator(".developer-payments")
        const paymentStatus = paymentsPage.getByRole("status").filter({ hasText: "signature-verified Stripe event recorded the sandbox payment as complete" })
        await expect(paymentStatus).toContainText("signature-verified Stripe event recorded the sandbox payment as complete")
        await expect(paymentStatus).toContainText("no tokens were credited")
        await expect(paymentsPage).toContainText("Verified checkout total: 1.00 CAD")
        await expect(paymentsPage).toContainText("cs_test_payment")
        const history = paymentsPage.locator("ol")
        await expect(history.getByText("complete", { exact: true }).first()).toBeVisible()
        await expect(history.getByRole("button", { name: "Resume checkout checkout:verified-payment" })).toHaveCount(0)

        await page.goto("/developer/payments?checkout=success&mode=subscription&session_id=cs_test_subscription")
        const subscriptionStatus = paymentsPage.getByRole("status").filter({ hasText: "signature-verified Stripe event recorded the subscription payment as complete" })
        await expect(subscriptionStatus).toContainText("signature-verified Stripe event recorded the subscription payment as complete")
        await expect(subscriptionStatus).toContainText("No membership entitlement was activated")
        await expect(paymentsPage).toContainText("cs_test_subscription")

        await page.goto("/developer/payments?checkout=cancelled&mode=payment")
        await expect(paymentsPage.getByRole("status").filter({ hasText: "was cancelled" })).toContainText("was cancelled")
        await page.goto("/developer/payments?checkout=cancelled&mode=subscription")
        await expect(paymentsPage.getByRole("status").filter({ hasText: "was cancelled" })).toContainText("was cancelled")
    })

    test("allows pending checkout history to be refreshed after webhook delivery", async ({ authenticatedPage: page }) => {
        const checkout = {
            id: "checkout:pending-return",
            user: "user:developer",
            provider: "stripe",
            providerCheckoutId: "cs_test_unpaid",
            mode: "payment",
            items: [{
                name: "ClassicForum payment sandbox prototype",
                price: 100,
                quantity: 1,
                currency: "cad",
            }],
            status: "open",
            total: 100,
            currency: "cad",
            createdAt: "2026-12-06T12:00:00.000Z",
            updatedAt: "2026-12-06T12:00:00.000Z",
        }
        let historyRequests = 0
        await page.route(url => url.pathname === "/api/developer/payments/checkout" && url.search === "", async route => {
            if (route.request().method() === "GET") {
                const status = historyRequests++ === 0 ? "open" : "complete"
                await route.fulfill({ json: [{ ...checkout, status }] })
                return
            }
            await route.continue()
        })
        await page.goto("/developer/payments?checkout=success&mode=payment&session_id=cs_test_unpaid")

        const paymentsPage = page.locator(".developer-payments")
        const pendingStatus = paymentsPage.getByRole("status").filter({ hasText: "Waiting for a signature-verified Stripe Checkout event" })
        await expect(pendingStatus).toContainText("Waiting for a signature-verified Stripe Checkout event")
        await expect(pendingStatus).toContainText("No tokens")
        await paymentsPage.getByRole("button", { name: "Check status again" }).click()
        await expect(paymentsPage.getByRole("status").filter({ hasText: "signature-verified Stripe event recorded the sandbox payment as complete" }))
            .toContainText("signature-verified Stripe event recorded the sandbox payment as complete")
        expect(historyRequests).toBe(2)
    })

    test("does not match a successful return without a session ID", async ({ authenticatedPage: page }) => {
        await page.goto("/developer/payments?checkout=success&mode=payment")

        const paymentsPage = page.locator(".developer-payments")
        await expect(paymentsPage.getByRole("status").filter({ hasText: "did not include a session ID" })).toContainText("did not include a session ID")
        await expect(paymentsPage.getByRole("button", { name: "Check status again" })).toHaveCount(0)
    })

    for (const checkoutCase of [
        {
            option: "One-time sandbox payment",
            priceLabel: "CAD $5.00",
            endpoint: "/api/developer/payments/checkout",
            mode: "payment",
            hostedUrl: "https://checkout.example.test/payment",
        },
        {
            option: "Monthly sandbox subscription",
            priceLabel: "CAD $5.00 per month",
            endpoint: "/api/developer/payments/checkout",
            mode: "subscription",
            hostedUrl: "https://checkout.example.test/subscription",
        },
    ]) {
        test(`checks out the ${checkoutCase.option} through its provider-neutral route`, async ({ authenticatedPage: page }) => {
            let requestMethod = ""
            let requestBody: unknown
            await page.route(url => url.pathname === checkoutCase.endpoint, async (route) => {
                if (route.request().method() !== "POST") {
                    await route.continue()
                    return
                }
                requestMethod = route.request().method()
                requestBody = route.request().postDataJSON()
                await route.fulfill({
                    json: {
                        id: "cs_test_payment",
                        url: checkoutCase.hostedUrl,
                    },
                })
            })
            await page.route("https://checkout.example.test/**", async route => {
                await route.fulfill({ contentType: "text/html", body: "Sandbox Checkout Test" })
            })
            await page.goto("/developer/payments")

            const option = page.getByRole("radio", { name: new RegExp(checkoutCase.option) })
            await expect(page.getByText(checkoutCase.priceLabel, { exact: true }).first()).toBeVisible()
            await option.check()
            await page.getByRole("button", { name: "Proceed to Checkout" }).click()

            expect(requestMethod).toBe("POST")
            expect(requestBody).toEqual({ mode: checkoutCase.mode })
            await expect(page).toHaveURL(checkoutCase.hostedUrl)
            await expect(page.getByText("Sandbox Checkout Test")).toBeVisible()
        })
    }
})

test.describe("developer error filters", () => {
    test("lays out developer error filters like feed search", async ({ authenticatedPage: page }) => {
        await page.goto("/developer/errors")

        const filters = page.locator(".filters")
        const fields = filters.locator(":scope > .field")
        await expect(filters).toBeVisible()
        await expect(filters).toHaveCSS("flex-wrap", "wrap")
        await expect(fields).toHaveCount(5)
        for (const field of await fields.all()) {
            await expect(field).toHaveCSS("flex-direction", "column")
        }
    })

    test("applies developer error filters when changed and searches by request ID", async ({ authenticatedPage: page }) => {
        const queries: string[] = []
        await page.route(url => url.pathname === "/api/developer/error", async route => {
            queries.push(new URL(route.request().url()).search)
            await route.continue()
        })
        await page.goto("/developer/errors")

        await page.getByLabel("Results").selectOption("25")
        await expect.poll(() => queries.some(query => new URLSearchParams(query).get("limit") === "25")).toBe(true)

        const requestId = `search-${uniqueTestId()}`
        const requestIdInput = page.getByRole("searchbox", { name: "ID" })
        await requestIdInput.fill(requestId)
        await requestIdInput.press("Tab")
        await expect.poll(() => new URL(page.url()).searchParams.get("requestId")).toBe(requestId)
        await expect.poll(() => queries.some(query => new URLSearchParams(query).get("requestId") === requestId)).toBe(true)
    })
})

test("scrolls long database query history within its panel", async ({ authenticatedPage: page }) => {
    const adminSession = await readAdminSession()
    await page.addInitScript(({ userId }) => {
        const key = `cache:${userId}`
        const cache = JSON.parse(sessionStorage.getItem(key) ?? "{}")
        cache["query.history"] = Array.from({ length: 20 }, (_, index) => `SELECT ${"column".repeat(40)} AS value_${index}`)
        sessionStorage.setItem(key, JSON.stringify(cache))
    }, { userId: adminSession.user.id })
    await page.goto("/developer/query")

    const history = page.locator("ol.history")
    const entries = history.locator(":scope > li > article.query")
    await expect(entries).toHaveCount(20)
    const codeblock = history.locator(".codeblock").first()
    await expect(codeblock).toHaveCSS("overflow-x", "auto")
    await expect(codeblock).toHaveCSS("overflow-y", "hidden")
    const actionButton = history.locator("footer.tools button").first()
    const expectedHoverColors = await page.locator("html").evaluate(root => {
        const probe = document.createElement("span")
        probe.style.color = "var(--light-base)"
        probe.style.backgroundColor = "var(--secondary-3)"
        root.append(probe)
        const styles = getComputedStyle(probe)
        const colors = { color: styles.color, backgroundColor: styles.backgroundColor }
        probe.remove()
        return colors
    })
    await actionButton.hover()
    await expect(actionButton).toHaveCSS("color", expectedHoverColors.color)
    await expect(actionButton).toHaveCSS("background-color", expectedHoverColors.backgroundColor)

    const dimensions = await history.evaluate(element => ({
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
    }))
    expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.clientHeight)
    const entryHeight = await entries.first().evaluate(element => element.clientHeight)
    expect(entryHeight).toBeLessThan(dimensions.clientHeight)
    const horizontalDimensions = await codeblock.evaluate(element => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
    }))
    expect(horizontalDimensions.scrollWidth).toBeGreaterThan(horizontalDimensions.clientWidth)

    await codeblock.hover()
    await page.mouse.wheel(500, 0)
    await expect.poll(() => codeblock.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)

    await codeblock.hover()
    await page.mouse.wheel(0, 500)
    await expect.poll(() => history.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
})

test("scrolls long database query results within the codeblock", async ({ authenticatedPage: page }) => {
    const adminSession = await readAdminSession()
    await page.addInitScript(({ userId }) => {
        const key = `cache:${userId}`
        const cache = JSON.parse(sessionStorage.getItem(key) ?? "{}")
        cache["query.tab"] = "Results"
        cache["query.results"] = [{
            rows: Array.from({ length: 80 }, (_, index) => ({
                index,
                value: `query result ${index}`,
            })),
        }]
        sessionStorage.setItem(key, JSON.stringify(cache))
    }, { userId: adminSession.user.id })
    await page.goto("/developer/query")

    const codeblock = page.locator(".results .codeblock")
    await expect(codeblock).toBeVisible()
    await expect(codeblock).toHaveCSS("overflow-y", "auto")
    const dimensions = await codeblock.evaluate(element => ({
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
    }))
    expect(dimensions.scrollHeight).toBeGreaterThan(dimensions.clientHeight)

    await codeblock.hover()
    await page.mouse.wheel(0, 500)
    await expect.poll(() => codeblock.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
})
