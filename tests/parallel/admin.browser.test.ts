import { expect, test } from "../utils/browser-fixtures"

test("stacks admin settings navigation on narrow screens", async ({ authenticatedPage: page }) => {
    await page.setViewportSize({ width: 400, height: 900 })
    await page.goto("/admin/settings")

    const panel = page.locator(".settings-panel")
    const navigation = panel.locator("nav.tabs")
    const content = panel.locator(".settings-content")
    const feedsTab = navigation.locator(".settings-tab-feeds")
    await expect(feedsTab).toBeVisible()
    await feedsTab.click()
    await expect(content.getByText("Allows users to find and search for content.")).toBeVisible()

    const layout = () => panel.evaluate(element => {
        const nav = element.querySelector("nav.tabs")!
        const section = element.querySelector(".settings-content")!
        const page = element.closest(".settings-page")!
        const navBounds = nav.getBoundingClientRect()
        const sectionBounds = section.getBoundingClientRect()
        const pageBounds = page.getBoundingClientRect()
        return {
            pageWidth: pageBounds.width,
            viewportWidth: innerWidth,
            direction: getComputedStyle(element).flexDirection,
            navFits: nav.scrollWidth <= nav.clientWidth,
            navLeft: navBounds.left,
            navBottom: navBounds.bottom,
            contentLeft: sectionBounds.left,
            contentTop: sectionBounds.top,
            contentWidth: sectionBounds.width,
            documentFits: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        }
    })

    for (const width of [390, 400]) {
        await page.setViewportSize({ width, height: 900 })
        await expect.poll(async () => (await layout()).direction).toBe("column")
        const mobileLayout = await layout()
        expect(mobileLayout.pageWidth).toBeGreaterThan(mobileLayout.viewportWidth - 1)
        expect(mobileLayout.pageWidth).toBeLessThanOrEqual(mobileLayout.viewportWidth)
        expect(mobileLayout.navFits).toBe(true)
        expect(mobileLayout.contentTop).toBeGreaterThan(mobileLayout.navBottom)
        expect(mobileLayout.contentWidth).toBeGreaterThan(250)
        expect(mobileLayout.documentFits).toBe(true)
    }

    for (const width of [768, 1280]) {
        await page.setViewportSize({ width, height: 900 })
        await expect.poll(async () => (await layout()).direction).toBe("row")
        const desktopLayout = await layout()
        expect(desktopLayout.pageWidth).toBeGreaterThan(desktopLayout.viewportWidth - 1)
        expect(desktopLayout.pageWidth).toBeLessThanOrEqual(desktopLayout.viewportWidth)
        expect(desktopLayout.contentLeft).toBeGreaterThan(desktopLayout.navLeft)
        expect(desktopLayout.navFits).toBe(true)
        expect(desktopLayout.documentFits).toBe(true)
    }

    await page.goto("/admin/users")
    const boundedPage = page.locator("article.content-width")
    await expect(boundedPage).toBeVisible()
    const boundedLayout = await boundedPage.evaluate(element => {
        const bounds = element.getBoundingClientRect()
        const style = getComputedStyle(element)
        return {
            left: bounds.left,
            width: bounds.width,
            maxWidth: parseFloat(style.maxWidth),
            horizontalPadding: parseFloat(style.paddingLeft) + parseFloat(style.paddingRight),
            viewportWidth: innerWidth,
        }
    })
    expect(boundedLayout.width).toBeLessThanOrEqual(boundedLayout.maxWidth + boundedLayout.horizontalPadding)
    expect(boundedLayout.left).toBeCloseTo((boundedLayout.viewportWidth - boundedLayout.width) / 2, 0)
})

test("filters users by role and resets to all users", async ({ authenticatedPage: page }) => {
    const makeUser = (name: string, roles: string[]) => ({
        id: `user:${name}`,
        name,
        roles,
        score: 0,
        votes: { positive: [], misleading: [], negative: [], awards: [], saves: [] },
        topics: [],
        followers: [],
        following: [],
        dateJoined: "2026-12-01T00:00:00.000Z",
        visits: 0,
        tokens: 0,
        traits: [],
    })
    const users = [
        makeUser("member-user", []),
        makeUser("moderator-user", ["moderator"]),
        makeUser("administrator-user", ["admin"]),
        makeUser("developer-user", ["developer"]),
        makeUser("multi-role-user", ["admin", "moderator"]),
    ]

    await page.route(url => url.pathname === "/api/user", route => route.fulfill({ json: users }))
    await page.goto("/admin/users")

    const rows = page.locator("ul.box > li")
    const roleFilters = page.locator("article.content-width nav")
    await expect(rows).toHaveCount(users.length)
    await expect(roleFilters.getByRole("button", { name: /All/ })).toHaveClass(/selected/)

    await roleFilters.getByRole("button", { name: /Moderators/ }).click()
    await expect(rows).toHaveCount(2)
    await expect(rows.filter({ hasText: "moderator-user" })).toHaveCount(1)
    await expect(rows.filter({ hasText: "multi-role-user" })).toHaveCount(1)

    await roleFilters.getByRole("button", { name: /Admins/ }).click()
    await expect(rows).toHaveCount(2)
    await expect(rows.filter({ hasText: "administrator-user" })).toHaveCount(1)
    await expect(rows.filter({ hasText: "multi-role-user" })).toHaveCount(1)

    await roleFilters.getByRole("button", { name: /Developers/ }).click()
    await expect(rows).toHaveCount(1)
    await expect(rows.filter({ hasText: "developer-user" })).toHaveCount(1)

    await roleFilters.getByRole("button", { name: /Developers/ }).click()
    await expect(rows).toHaveCount(users.length)
})

test("shows log targets with expanded details in admin and moderator logs", async ({ authenticatedPage: page }) => {
    const target = "thread:log-target"
    const action = "thread.locked"
    const log = {
        id: "moderatorLog:browser-target",
        actor: { id: "user:developer", name: "developer", roles: ["admin", "moderator", "developer"] },
        target,
        action,
        details: { reason: "browser log target" },
        time: "2026-12-06T12:00:00.000Z",
    }

    await page.route(url => url.pathname === "/api/admin/logs/moderator", route => route.fulfill({ json: [log] }))

    for (const path of ["/admin/logs", "/moderator/logs"]) {
        await page.goto(path)
        const actionTag = page.getByText(action, { exact: true })
        await expect(actionTag).toBeVisible()
        await expect(page.getByText(target, { exact: false })).toHaveCount(0)
        await actionTag.click()
        await expect(page.getByText(target, { exact: false })).toBeVisible()
    }
})
