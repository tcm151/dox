import { expect, readAdminSession, seedBrowserSession, test } from "../utils/browser-fixtures"
import type { AppSettings } from "../../shared/types"

for (const { name, support, additional, expected } of [
    { name: "no configured addresses", support: " ", additional: " ; ; ", expected: [] },
    { name: "only additional addresses", support: "", additional: " first@example.test ; ; second@example.test; ", expected: ["first@example.test", "second@example.test"] },
    { name: "a support address", support: " support@example.test ", additional: "", expected: ["support@example.test"] },
]) {
    test(`renders contact emails with ${name}`, async ({ authenticatedPage: page }) => {
        await page.route(url => url.pathname === "/api/settings/default", async route => {
            const response = await route.fetch()
            const settings = await response.json() as AppSettings
            await route.fulfill({
                response,
                json: { ...settings, email: { ...settings.email, support, additional } },
            })
        })
        await page.goto("/inbox")
        await page.getByRole("link", { name: "Contact", exact: true }).click()
        await expect(page).toHaveURL(/\/contact$/)
        const addresses = page.locator('a[href^="mailto:"]')
        await expect(addresses).toHaveText(expected)
        for (const [index, address] of expected.entries()) {
            await expect(addresses.nth(index)).toHaveAttribute("href", `mailto:${address}`)
        }
        await expect(page.getByText("No contact emails have been configured yet.", { exact: true }))
            .toHaveCount(expected.length ? 0 : 1)
    })
}

test("gives compact feed tabs descriptive accessible names", async ({ page }) => {
    await page.goto("/feed/home")

    const navigation = page.locator(".tabbed-shell > nav.tabstrip")
    for (const label of ["Search", "Topics", "Home", "Posts", "Links", "Threads", "Galleries"]) {
        const link = navigation.getByRole("link", { name: label, exact: true })
        await expect(link).toBeVisible()
        await expect(link).toHaveAttribute("aria-label", label)
    }
})

test("restores the selected feed sort when returning from a content detail page", async ({ authenticatedPage: page }) => {
    const feedSorts: string[] = []
    let documentRequests = 0
    page.on("request", (request) => {
        if (request.resourceType() === "document") documentRequests++

        const url = new URL(request.url())
        if (url.pathname === "/api/post") feedSorts.push(url.searchParams.get("sortBy") ?? "")
    })

    await page.goto("/feed/posts")
    const posts = page.locator(".feed-items .post")
    await expect(posts.first()).toBeVisible()

    const selectedSort = page.locator("header.sorting button.selected")
    if (await selectedSort.getAttribute("title") === "New") {
        const hotSort = page.locator('header.sorting button[title="Hot"]')
        const hotResponse = page.waitForResponse(response => {
            const url = new URL(response.url())
            return url.pathname === "/api/post" && url.searchParams.get("sortBy") === "hot"
        })
        await Promise.all([hotResponse, hotSort.click()])
    }

    const newSort = page.locator('header.sorting button[title="New"]')
    const newResponse = page.waitForResponse(response => {
        const url = new URL(response.url())
        return url.pathname === "/api/post" && url.searchParams.get("sortBy") === "new"
    })
    await Promise.all([newResponse, newSort.click()])
    await expect(newSort).toHaveClass(/\bselected\b/)
    await expect(posts.first()).toBeVisible()

    await posts.first().locator(".main").click()
    await expect(page).toHaveURL(/\/post\/[^/]+$/)
    await page.goBack()
    await expect(page).toHaveURL(/\/feed\/posts$/)
    await expect(posts.first()).toBeVisible()
    await expect(newSort).toHaveClass(/\bselected\b/)
    expect(documentRequests).toBe(1)

    const refreshResponse = page.waitForResponse(response => {
        const url = new URL(response.url())
        return url.pathname === "/api/post" && url.searchParams.get("sortBy") === "new"
    })
    await Promise.all([refreshResponse, page.getByRole("button", { name: "Refresh feed" }).click()])
    expect(feedSorts[feedSorts.length - 1]).toBe("new")
})

test("resets tab state on an app update and restores the browser-wide session", async ({ page }) => {
    const { user, accessToken } = await readAdminSession()
    const cacheKey = `cache:${user.id}`
    const tokens = JSON.stringify({ access: accessToken })
    const profiles = JSON.stringify([{ id: user.id, name: user.name, token: accessToken }])

    await page.goto("/feed/home")
    await expect(page.locator("nav").getByText("Login", { exact: true })).toBeVisible()
    await page.evaluate(({ user, tokens, profiles }) => {
        sessionStorage.setItem("authenticated", "true")
        sessionStorage.setItem("user", JSON.stringify(user))
        localStorage.setItem("authenticated", "true")
        localStorage.setItem("tokens", tokens)
        localStorage.setItem("profiles", profiles)
    }, { user, tokens, profiles })
    await page.evaluate(key => sessionStorage.setItem(key, "{}"), cacheKey)

    await page.reload()
    await expect(page.locator("nav").getByText(user.name, { exact: true })).toBeVisible()
    const hot = page.locator('button[title="Hot"]')
    await expect(hot).toHaveClass(/\bselected\b/)
    const top = page.locator('button[title="Top"]')
    await top.click()
    await expect(top).toHaveClass(/\bselected\b/)
    await expect.poll(() => page.evaluate(key => JSON.parse(sessionStorage.getItem(key) ?? "{}")["feed.sort"], cacheKey)).toBeUndefined()

    await page.reload()
    await expect(page.locator("nav").getByText(user.name, { exact: true })).toBeVisible()
    await expect(hot).toHaveClass(/\bselected\b/)
    await expect(top).not.toHaveClass(/\bselected\b/)

    await page.evaluate(() => sessionStorage.setItem("appVersion", "previous-version"))
    await page.reload()
    await expect(page.locator("nav").getByText(user.name, { exact: true })).toBeVisible()
    expect(await page.evaluate(key => ({
        cache: JSON.parse(sessionStorage.getItem(key) ?? "{}"),
        authenticated: localStorage.getItem("authenticated"),
        tokens: localStorage.getItem("tokens"),
        profiles: localStorage.getItem("profiles"),
    }), cacheKey)).toEqual({ cache: {}, authenticated: "true", tokens, profiles })
})

test("clears an expired active token and stops sending it on navigation", async ({ authenticatedPage }) => {
    await authenticatedPage.goto("/feed")
    const expiredSession = await authenticatedPage.evaluate(() => ({
        user: JSON.parse(sessionStorage.getItem("user") ?? "{}") as { id: string, name: string },
        token: JSON.parse(localStorage.getItem("tokens") ?? "{}").access as string,
    }))
    await authenticatedPage.evaluate(({ user, token }) => {
        localStorage.setItem("profiles", JSON.stringify([{ id: user.id, name: user.name, token }]))
    }, expiredSession)

    const notificationTokens: string[] = []
    await authenticatedPage.route("**/api/profile/notifications**", async route => {
        notificationTokens.push((await route.request().allHeaders()).authorization ?? "")
        await route.fulfill({
            status: 401,
            contentType: "application/json",
            body: JSON.stringify({
                statusCode: 401,
                statusMessage: "Failed to authenticate request.",
            }),
        })
    })

    await authenticatedPage.goto("/inbox")
    await expect.poll(() => authenticatedPage.evaluate(() => ({
        authenticated: localStorage.getItem("authenticated"),
        userId: JSON.parse(sessionStorage.getItem("user") ?? "{}").id,
        token: JSON.parse(localStorage.getItem("tokens") ?? "{}").access,
        profiles: JSON.parse(localStorage.getItem("profiles") ?? "[]"),
    }))).toEqual({
        authenticated: "false",
        userId: "user:temp",
        token: "",
        profiles: [],
    })
    await expect(authenticatedPage.locator("nav").getByText("Login", { exact: true })).toBeVisible()
    const failedRequestsWithExpiredToken = notificationTokens.filter(token => token === expiredSession.token).length
    expect(failedRequestsWithExpiredToken).toBeGreaterThan(0)

    const apiAuthorizationHeaders: string[] = []
    authenticatedPage.on("request", request => {
        if (new URL(request.url()).pathname.startsWith("/api/")) {
            apiAuthorizationHeaders.push(request.headers().authorization ?? "")
        }
    })

    await authenticatedPage.locator('nav a[title="Home"]').click()
    await expect(authenticatedPage).toHaveURL(/\/feed/)
    await expect.poll(() => apiAuthorizationHeaders.length).toBeGreaterThan(0)
    expect(apiAuthorizationHeaders).not.toContain(expiredSession.token)
    expect(notificationTokens.filter(token => token === expiredSession.token)).toHaveLength(failedRequestsWithExpiredToken)
})

test("clears an active token when a session API request returns unauthorized", async ({ page }) => {
    await seedBrowserSession(page, await readAdminSession())
    let settingsRequests = 0
    await page.route("**/api/profile/settings**", async route => {
        settingsRequests++
        await route.fulfill({
            status: 401,
            contentType: "application/json",
            body: JSON.stringify({
                statusCode: 401,
                statusMessage: "This session is expired.",
            }),
        })
    })

    await page.goto("/feed/home")
    await expect.poll(() => settingsRequests).toBeGreaterThan(0)
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("tokens") ?? "{}").access)).toBe("")
    await expect(page.locator("nav").getByText("Login", { exact: true })).toBeVisible()
})

test("keeps signed-out compact navigation controls accessible", async ({ page }) => {
    await page.setViewportSize({ width: 240, height: 812 })
    await page.goto("/about")

    const navigation = page.locator("nav.tabstrip").first()
    const login = navigation.getByRole("button", { name: "Login", exact: true })
    const register = navigation.getByRole("link", { name: "Register", exact: true })

    await expect(navigation.locator(".right")).toHaveClass(/\bcompact\b/)
    await expect(navigation.locator(".right button span")).toBeHidden()
    await expect(navigation.locator(".right a span")).toBeHidden()
    await expect(login).toBeVisible()
    await expect(register).toBeVisible()
    await expect(login).toHaveAttribute("aria-label", "Login")
    await expect(register).toHaveAttribute("aria-label", "Register")
})

test("closes the Login popup without authenticating", async ({ page }) => {
    await page.goto("/feed")
    const loginTrigger = page.locator("nav").getByRole("button", { name: "Login", exact: true })
    await loginTrigger.click()

    const loginDialog = page.getByRole("dialog", { name: "Login", exact: true })
    const username = loginDialog.getByRole("textbox", { name: "Username", exact: true })
    const password = loginDialog.locator("input[type='password']")
    await expect(loginDialog).toBeVisible()
    await expect(username).toBeFocused()
    await expect(password).toBeVisible()
    await expect(password).toHaveAccessibleName("Password")

    await page.keyboard.press("Shift+Tab")
    await expect(loginDialog.getByRole("button", { name: "Cancel", exact: true })).toBeFocused()
    await page.keyboard.press("Tab")
    await expect(username).toBeFocused()

    await page.keyboard.press("Tab")
    await expect(password).toBeFocused()
    await page.keyboard.press("Tab")
    await expect(loginDialog.getByRole("button", { name: "Login", exact: true })).toBeFocused()
    await page.keyboard.press("Tab")
    await expect(loginDialog.getByRole("button", { name: "Cancel", exact: true })).toBeFocused()
    await page.keyboard.press("Tab")
    await expect(username).toBeFocused()
    await page.keyboard.press("Escape")

    await expect(loginDialog).toHaveAttribute("open", "")
    await expect(loginDialog).toBeHidden()
    await expect(loginTrigger).toBeFocused()
})

test.describe("authenticated navigation", () => {
    test("gives authenticated global navigation controls descriptive accessible names", async ({ authenticatedPage }) => {
        await authenticatedPage.goto("/feed")
        const navigation = authenticatedPage.getByRole("navigation").filter({
            has: authenticatedPage.getByRole("button", { name: "Feedback", exact: true }),
        })
        const home = navigation.getByRole("link", { name: "Home", exact: true })
        const profile = navigation.getByRole("link", { name: /^Profile / })
        const feedback = navigation.getByRole("button", { name: "Feedback", exact: true })
        const logout = navigation.getByRole("button", { name: "Logout", exact: true })

        await expect(home).toBeVisible()
        await expect(profile).toBeVisible()
        await expect(profile).toHaveAttribute("aria-label", /^Profile /)
        await expect(feedback).toBeVisible()
        await expect(logout).toBeVisible()

        for (const name of ["Moderator", "Admin", "Developer", "Submit", "Inbox"]) {
            await expect(navigation.getByRole("link", { name, exact: true })).toBeVisible()
        }
    })

    test("adapts global navigation labels to the available width", async ({ authenticatedPage }) => {
        await authenticatedPage.setViewportSize({ width: 375, height: 812 })
        await authenticatedPage.goto("/developer/tasks")

        const navigation = authenticatedPage.getByRole("navigation").filter({
            has: authenticatedPage.getByRole("button", { name: "Feedback", exact: true }),
        })
        const left = navigation.locator(".left")
        const right = navigation.locator(".right")

        await expect(left).toHaveClass(/\bcompact\b/)
        await expect(right).toHaveClass(/\bcompact\b/)
        await expect(left.locator('a[title="Moderator"] span')).toBeHidden()
        await expect(left.locator('a[title="Developer"] span')).toBeHidden()
        await expect(left.getByRole("link", { name: "Developer", exact: true })).toBeVisible()
        await expect(right.locator('a[title="Submit"] span')).toBeHidden()

        const narrowWidth = await navigation.evaluate(element => ({
            clientWidth: element.clientWidth,
            scrollWidth: element.scrollWidth,
        }))
        expect(narrowWidth.scrollWidth).toBeLessThanOrEqual(narrowWidth.clientWidth)

        await authenticatedPage.setViewportSize({ width: 1280, height: 812 })
        await expect(left).not.toHaveClass(/\bcompact\b/)
        await expect(right).not.toHaveClass(/\bcompact\b/)
        await expect(left.locator('a[title="Developer"] span')).toBeVisible()
        await expect(right.locator('a[title="Submit"] span')).toBeVisible()
    })

    test("opens and closes the Profiles window from authenticated navigation", async ({ authenticatedPage }) => {
        await authenticatedPage.goto("/feed")
        await expect(authenticatedPage.locator("nav").getByRole("link", { name: "Submit" })).toBeVisible()
        await expect(authenticatedPage.locator("nav").getByRole("link", { name: "Inbox" })).toBeVisible()

        const profileLink = authenticatedPage.getByRole("navigation").filter({
            has: authenticatedPage.getByRole("button", { name: "Feedback", exact: true }),
        }).getByRole("link", { name: /^Profile / })
        await expect(profileLink).toContainText("TestAdmin")
        await profileLink.click({ button: "right" })
        const profiles = authenticatedPage.getByRole("dialog", { name: "Profiles", exact: true })
        const close = profiles.getByRole("button", { name: "Close Profiles", exact: true })
        const newLogin = profiles.getByRole("button", { name: /New Login/ })

        await expect(profiles).toBeVisible()
        await expect(close).toBeFocused()
        await expect(newLogin).toBeVisible()
        await authenticatedPage.keyboard.press("Shift+Tab")
        await expect(newLogin).toBeFocused()
        await authenticatedPage.keyboard.press("Tab")
        await expect(close).toBeFocused()
        await close.click()
        await expect(profiles).toBeHidden()
    })

    test("opens a blank Login dialog when starting a new profile login", async ({ authenticatedPage }) => {
        await authenticatedPage.goto("/feed")
        const profileLink = authenticatedPage.getByRole("navigation").filter({
            has: authenticatedPage.getByRole("button", { name: "Feedback", exact: true }),
        }).getByRole("link", { name: /^Profile / })
        await profileLink.click({ button: "right" })

        const profiles = authenticatedPage.getByRole("dialog", { name: "Profiles", exact: true })
        await profiles.getByRole("button", { name: /New Login/ }).click()

        const login = authenticatedPage.getByRole("dialog", { name: "Login", exact: true })
        await expect(login.getByRole("textbox", { name: "Username", exact: true })).toHaveValue("")
    })

    test("prefills Login when a saved profile token has expired", async ({ authenticatedPage }) => {
        await authenticatedPage.goto("/feed")
        const profileName = "Expired Saved Profile"
        await authenticatedPage.evaluate((name) => {
            const profiles = JSON.parse(localStorage.getItem("profiles") ?? "[]") as Array<{
                id: string
                name: string
                token: string
            }>
            profiles.push({ id: "user:expired-saved-profile", name, token: "expired-saved-profile-token" })
            localStorage.setItem("profiles", JSON.stringify(profiles))
        }, profileName)
        await authenticatedPage.reload()
        await authenticatedPage.route(url => url.pathname === "/api/profile/authenticate", route => route.fulfill({
            status: 401,
            contentType: "application/json",
            body: JSON.stringify({ statusCode: 401, statusMessage: "This session is expired." }),
        }))

        const profileLink = authenticatedPage.getByRole("navigation").filter({
            has: authenticatedPage.getByRole("button", { name: "Feedback", exact: true }),
        }).getByRole("link", { name: /^Profile / })
        await profileLink.click({ button: "right" })
        const profiles = authenticatedPage.getByRole("dialog", { name: "Profiles", exact: true })
        await profiles.getByRole("button", { name: profileName, exact: true }).click()

        const login = authenticatedPage.getByRole("dialog", { name: "Login", exact: true })
        await expect(login.getByRole("textbox", { name: "Username", exact: true })).toHaveValue(profileName)
    })

    test("shows unread notification count on the inbox navigation icon", async ({ authenticatedPage }) => {
        await authenticatedPage.route("**/api/profile/notifications**", async (route) => {
            await route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({
                    total: 4,
                    items: [{
                        id: "notification:badge",
                        recipient: "user:browser",
                        context: "thread:badge",
                        message: "Badge notification",
                        time: new Date().toISOString(),
                        viewed: false,
                    }],
                    pageSize: 1,
                    offset: 0,
                    more: true,
                }),
            })
        })
        await authenticatedPage.goto("/feed")

        const inbox = authenticatedPage.locator("nav").getByRole("link", { name: "Inbox" })
        await expect(inbox).toBeVisible()
        await expect(inbox.locator(".icon-count-badge")).toHaveText("4")
    })
})

test("does not fetch inbox notifications during signed-out navigation", async ({ page }) => {
    let notificationRequests = 0
    page.on("request", (request) => {
        if (new URL(request.url()).pathname === "/api/profile/notifications") notificationRequests++
    })

    await page.goto("/about")
    await page.locator('nav a[title="Home"]').click()
    await expect(page).toHaveURL(/\/feed\/home$/)
    await page.waitForLoadState("networkidle")

    expect(notificationRequests).toBe(0)
})

test("renders a public page and navigates to contact", async ({ page }) => {
    const response = await page.goto("/about")
    expect(response?.status()).toBe(200)
    await expect(page).toHaveURL(/\/about$/)

    await expect(page.locator("main.page article")).toBeVisible()
    for (const width of [390, 400, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 })
        const layout = await page.locator("main.page > footer").evaluate(footer => {
            const main = footer.closest("main.page")
            if (!(main instanceof HTMLElement)) throw new Error("The shared footer has no page container.")
            const footerBounds = footer.getBoundingClientRect()
            const mainBounds = main.getBoundingClientRect()
            return {
                mainClientWidth: main.clientWidth,
                mainScrollWidth: main.scrollWidth,
                footerLeft: footerBounds.left,
                footerRight: footerBounds.right,
                mainLeft: mainBounds.left,
                mainRight: mainBounds.right,
            }
        })

        expect(layout.mainScrollWidth).toBeLessThanOrEqual(layout.mainClientWidth)
        expect(layout.footerLeft).toBeGreaterThanOrEqual(layout.mainLeft - 1)
        expect(layout.footerRight).toBeLessThanOrEqual(layout.mainRight + 1)
    }

    await expect(page.getByRole("link", { name: "Contact", exact: true })).toBeVisible()
    const contactLink = page.getByRole("link", { name: "Contact", exact: true })
    const expectedHoverColor = await page.locator("html").evaluate(root => {
        const probe = document.createElement("span")
        probe.style.color = "var(--link-dark)"
        root.append(probe)
        const color = getComputedStyle(probe).color
        probe.remove()
        return color
    })
    await contactLink.hover()
    await expect(contactLink).toHaveCSS("color", expectedHoverColor)
    await contactLink.click()

    await expect(page).toHaveURL(/\/contact$/)
    await expect(page.locator("main.page")).toBeVisible()
})