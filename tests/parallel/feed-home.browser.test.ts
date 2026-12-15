import { expect, test } from "../utils/browser-fixtures"

function isMemberFeed(url: URL) {
    return url.pathname === "/api/feed/following" || url.pathname === "/api/feed/mutuals"
}

test("keeps the configured app and page main landmarks without nested landmarks", async ({ authenticatedPage: page }) => {
    await page.goto("/feed/home")

    await expect(page.locator("main#app")).toHaveCount(1)
    await expect(page.locator("main.page")).toHaveCount(1)
    await expect(page.locator("main.page main")).toHaveCount(0)
})

test("uses the intended colors for common feed elements", async ({ authenticatedPage: page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.goto("/feed/home")
    await expect(page.locator(".feed-items .tag.positive").first()).toBeVisible()

    const color = (selector: string, property: "backgroundColor" | "borderColor" | "borderTopColor" | "color") =>
        page.locator(selector).first().evaluate((element, cssProperty) => {
            const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
            if (!context) throw new Error("Unable to create a canvas context for color normalization")
            const style = getComputedStyle(element)
            context.fillStyle = style[cssProperty]
            context.fillRect(0, 0, 1, 1)
            const [red, green, blue] = context.getImageData(0, 0, 1, 1).data
            return `#${[red, green, blue]
                .map(channel => channel.toString(16).padStart(2, "0"))
                .join("")}`
        }, property)

    const assertColor = async (selector: string, property: "backgroundColor" | "borderColor" | "borderTopColor" | "color", value: string, tolerance = 0) => {
        const actual = await color(selector, property)
        const channels = (hex: string) => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16))
        const expectedChannels = channels(value)
        const difference = Math.max(...channels(actual).map((channel, index) =>
                Math.abs(channel - expectedChannels[index]!),
        ))
        expect(difference, `${selector} ${property}: ${actual} vs ${value}`).toBeLessThanOrEqual(tolerance)
    }

    const cssColor = (name: string) => page.locator("html").evaluate((root, variable) => {
        const probe = document.createElement("span")
        probe.style.backgroundColor = `var(${variable})`
        root.append(probe)
        const value = getComputedStyle(probe).backgroundColor
        probe.remove()
        return value
    }, name)

    const refresh = page.locator("header.sorting button.refresh")
    await expect(refresh).toBeVisible()
    await expect(refresh).toHaveCSS("background-color", await cssColor("--primary"))
    await refresh.hover()
    await expect(refresh).toHaveCSS("background-color", await cssColor("--primary-hover"))
    await expect(refresh).toHaveCSS("color", await cssColor("--primary-contrast"))

    const root = page.locator("html")
    const colorMode = await root.getAttribute("data-color-mode")
    await root.evaluate(element => element.setAttribute("data-color-mode", "dark"))
    await refresh.hover()
    await expect(refresh).toHaveCSS("background-color", await cssColor("--primary-hover"))
    if (colorMode) {
        await root.evaluate((element, mode) => element.setAttribute("data-color-mode", mode), colorMode)
    }
    else {
        await root.evaluate(element => element.removeAttribute("data-color-mode"))
    }
    const expected = [
        [".tabbed-shell > nav.tabstrip a.selected", "color", "#e0e0e2", 1],
        [".feed-items .tag.positive", "backgroundColor", "#bef3e4", 0],
        [".feed-items .tag.positive", "color", "#1fad83", 0],
        [".feed-items .tag.misleading", "backgroundColor", "#ffecba", 0],
        [".feed-items .tag.misleading", "color", "#ffbf1a", 0],
        [".feed-items .tag.negative", "backgroundColor", "#fdd7cf", 0],
        [".feed-items .tag.negative", "color", "#f55d3e", 0],
        [".feed-items .tag.link", "backgroundColor", "#d0eafe", 0],
        [".feed-items .tag.link", "color", "#78c3fb", 0],
        [".feed-items .box.background", "backgroundColor", "#c0c2c7", 1],
    ] as const

    for (const [selector, property, value, tolerance = 0] of expected) {
        await expect(page.locator(selector).first()).toBeVisible()
        await assertColor(selector, property, value, tolerance)
    }

    await expect(page.locator(".tabbed-shell > nav.tabstrip a.selected").first())
        .toHaveCSS("background-color", await cssColor("--primary-hover"))
    await expect(page.locator(".tabbed-shell > nav.tabstrip"))
        .toHaveCSS("border-top-color", await cssColor("--primary-hover"))

    const newSort = page.locator('header.sorting button[title="New"]').first()
    const selectedSort = page.locator("header.sorting button.selected").first()
    await expect(newSort).toHaveCSS("background-color", await cssColor("--light-2"))
    await expect(newSort).toHaveCSS("color", await cssColor("--secondary"))
    await expect(selectedSort).toHaveCSS("background-color", await cssColor("--secondary"))
    await expect(selectedSort).toHaveCSS("color", await cssColor("--secondary-contrast"))
    await expect(selectedSort).toHaveCSS("box-shadow", "none")
    await expect(page.locator(".feed-items .tag.secondary.inverted").first())
        .toHaveCSS("background-color", await cssColor("--light-2"))
    await expect(page.locator(".feed-items .tag.secondary.inverted").first())
        .toHaveCSS("color", await cssColor("--secondary"))

    const hoverExpected = [
        [".feed-items .tag.positive", "color", "#bef3e4", 0],
        [".feed-items .tag.positive", "backgroundColor", "#1fad83", 0],
        [".feed-items .tag.misleading", "color", "#ffecba", 0],
        [".feed-items .tag.misleading", "backgroundColor", "#ffbf1a", 0],
        [".feed-items .tag.negative", "color", "#fdd7cf", 0],
        [".feed-items .tag.negative", "backgroundColor", "#f55d3e", 0],
        [".feed-items .tag.link", "color", "#d0eafe", 0],
        [".feed-items .tag.link", "backgroundColor", "#78c3fb", 0],
        [".tabbed-shell > nav.tabstrip a:not(.selected)", "color", "#e0e0e2", 1],
    ] as const

    for (const [selector, property, value, tolerance] of hoverExpected) {
        await page.locator(selector).first().hover()
        await assertColor(selector, property, value, tolerance)
    }

    const tabAnchor = page.locator(".tabbed-shell > nav.tabstrip a:not(.selected)").first()
    await tabAnchor.hover()
    await expect(tabAnchor).toHaveCSS("background-color", await cssColor("--primary-hover"))

    await newSort.hover()
    await expect(newSort).toHaveCSS("background-color", await cssColor("--secondary"))
    await expect(newSort).toHaveCSS("color", await cssColor("--secondary-contrast"))

    await selectedSort.hover()
    await expect(selectedSort).toHaveCSS("background-color", await cssColor("--secondary"))
    await expect(selectedSort).toHaveCSS("color", await cssColor("--secondary-contrast"))
    const selectedHoverShadow = await selectedSort.evaluate(element => getComputedStyle(element).boxShadow)
    expect(selectedHoverShadow).toContain(await cssColor("--secondary-contrast"))
    expect(selectedHoverShadow).toContain("inset")

    const metadata = page.locator(".feed-items .tag.secondary.inverted").first()
    await metadata.hover()
    await expect(metadata).toHaveCSS("background-color", await cssColor("--secondary"))
    await expect(metadata).toHaveCSS("color", await cssColor("--secondary-contrast"))

    const card = page.locator(".feed-items .hover-shadow").first()
    await card.hover()
    const shadowColor = await page.locator("html").evaluate(root => {
        const probe = document.createElement("span")
        probe.style.color = "color-mix(in srgb, var(--secondary) 6.7%, transparent)"
        root.append(probe)
        const color = getComputedStyle(probe).color
        probe.remove()
        return color
    })
    await expect.poll(() => card.evaluate(element => getComputedStyle(element).boxShadow))
        .toContain(shadowColor)
})

test("keeps signed-out Home on Popular despite a cached member feed", async ({ page }) => {
    const memberRequests: string[] = []
    const hydrationErrors: string[] = []
    page.on("request", (request) => {
        if (isMemberFeed(new URL(request.url()))) memberRequests.push(request.url())
    })
    page.on("console", (message) => {
        if (message.text().includes("Hydration completed but contains mismatches")) hydrationErrors.push(message.text())
    })

    await page.goto("/feed/home")
    const popular = page.getByRole("button", { name: /^popular$/i })
    const sample = page.locator(".feed-items").getByRole("heading", { name: "Browser suite sample post", exact: true })
    await expect(popular).toBeDisabled()
    await expect(sample).toBeVisible()

    for (const feedType of ["following", "mutuals"]) {
        await page.evaluate((type) => {
            sessionStorage.setItem("cache:user:temp", JSON.stringify({ "feed.type": type }))
        }, feedType)
        await page.reload()
        await expect(popular).toBeDisabled()
        await expect(sample).toBeVisible()
    }

    expect(memberRequests).toEqual([])
    expect(hydrationErrors).toEqual([])
})

test("returns to Popular when signing out with Mutuals selected", async ({ authenticatedPage: page }) => {
    await page.route(url => url.pathname === "/api/feed/mutuals", async (route) => {
        await route.fulfill({ json: { items: [], pageSize: 20, offset: 0, more: false } })
    })
    // The authenticated fixture shares its server session with other browser tests.
    await page.route(url => url.pathname === "/api/profile/logout", route => route.fulfill({ status: 204 }))
    await page.goto("/feed/home")

    await page.getByRole("button", { name: /^popular$/i }).click()
    await page.getByRole("button", { name: /^following$/i }).click()
    await expect(page.getByRole("button", { name: /^mutuals$/i })).toBeVisible()
    await expect(page.locator(".feed-items").getByText("There is nothing here currently.", { exact: true })).toBeVisible()

    const memberRequests: string[] = []
    page.on("request", (request) => {
        if (isMemberFeed(new URL(request.url()))) memberRequests.push(request.url())
    })

    await page.locator("nav button[title='Logout']").click()
    await expect(page.getByRole("button", { name: /^popular$/i })).toBeDisabled()
    await expect(page.locator(".feed-items").getByRole("heading", { name: "Browser suite sample post", exact: true })).toBeVisible()
    expect(memberRequests).toEqual([])
})

test("retains loaded Home feed items after a refresh fails", async ({ authenticatedPage: page }) => {
    await page.goto("/feed/home")

    let requests = 0
    await expect(page.getByText("Browser suite sample post", { exact: true })).toBeVisible()
    await expect(page.locator(".feed-items .empty-state")).toHaveCount(0)
    const feedItems = page.locator("ul.feed-items > li")
    const loadedItemCount = await feedItems.count()
    expect(loadedItemCount).toBeGreaterThan(0)

    await page.route(url => url.pathname === "/api/feed/popular", async (route) => {
        requests++
        await route.fulfill({
            status: 400,
            contentType: "application/json",
            headers: { "x-request-id": "feed-refresh-failure" },
            body: JSON.stringify({ statusCode: 400, statusMessage: "Simulated feed refresh failure" }),
        })
    })

    const refreshButton = page.locator("button.refresh")
    await expect(refreshButton).toHaveAccessibleName("Refresh feed")
    await refreshButton.click()
    await expect.poll(() => requests).toBe(1)
    await expect(feedItems).toHaveCount(loadedItemCount)
    await expect(feedItems.first()).toBeVisible()
    await expect(page.locator(".feed-items .empty-state")).toHaveCount(0)
    await expect(page.getByText("Browser suite sample post", { exact: true })).toBeVisible()
    await expect(page.locator(".hint.danger")).toBeVisible()
})

test("adapts feed tabs and sorting controls to narrow viewports", async ({ authenticatedPage: page }) => {
    await page.goto("/feed/home")

    const tabstrip = page.locator(".tabbed-shell > nav.tabstrip")

    for (const width of [390, 400, 768]) {
        await page.setViewportSize({ width, height: 900 })
        await expect(tabstrip).toHaveClass(/\bcompact\b/)
        await expect(tabstrip.locator('a[title="Search"] span')).toBeHidden()
        await expect(tabstrip.locator('a[title="Home"] span')).toBeVisible()
        await expect.poll(() => tabstrip.evaluate(nav => nav.scrollWidth <= nav.clientWidth)).toBe(true)
        for (const name of ["New", "Hot", "Top"]) {
            await expect(page.getByRole("button", { name, exact: true })).toBeVisible()
        }
        await expect.poll(() => page.evaluate(() =>
            document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        )).toBe(true)
        await expect.poll(() => page.locator("header.sorting button").evaluateAll(buttons =>
            buttons.every((button) => {
                const bounds = button.getBoundingClientRect()
                return bounds.left >= 0 && bounds.right <= window.innerWidth
            }),
        )).toBe(true)
    }

    await page.setViewportSize({ width: 1280, height: 900 })
    await expect(tabstrip).not.toHaveClass(/\bcompact\b/)
    await expect(tabstrip.locator('a[title="Search"] span')).toBeVisible()
    await expect.poll(() => tabstrip.evaluate(nav => nav.scrollWidth <= nav.clientWidth)).toBe(true)
    await expect.poll(() => page.evaluate(() =>
        document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    )).toBe(true)
    await expect.poll(() => page.locator("header.sorting button").evaluateAll(buttons =>
        buttons.every((button) => {
            const bounds = button.getBoundingClientRect()
            return bounds.left >= 0 && bounds.right <= window.innerWidth
        }),
    )).toBe(true)
})
