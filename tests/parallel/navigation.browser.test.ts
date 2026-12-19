import { expect, readAdminSession, seedBrowserSession, test } from "../utils/browser-fixtures"
import type { AppSettings } from "../../shared/types"
import { extractId } from "../../shared/utils/records"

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
        await expect(page.getByRole("listitem").filter({ hasText: /no contact emails/i }))
            .toHaveCount(expected.length ? 0 : 1)
    })
}

// test("restores the selected feed sort when returning from a content detail page", async ({ authenticatedPage: page }) => {
//     let documentRequests = 0
//     page.on("request", (request) => {
//         if (request.resourceType() === "document") documentRequests++
//     })

//     await page.emulateMedia({ reducedMotion: "reduce" })
//     await page.goto("/feed/search")
//     await page.locator(".tabbed-shell > nav.tabstrip").getByRole("link", { name: "Posts", exact: true }).click()
//     const posts = page.locator(".feed-items .post")
//     await expect(posts.first()).toBeVisible()

//     const selectedSort = page.locator("header.sorting button.selected")
//     if (await selectedSort.getAttribute("title") === "New") {
//         const hotSort = page.locator('header.sorting button[title="Hot"]')
//         const hotResponse = page.waitForResponse(response => {
//             const url = new URL(response.url())
//             return url.pathname === "/api/post" && url.searchParams.get("sortBy") === "hot"
//         })
//         await Promise.all([hotResponse, hotSort.click()])
//     }

//     const newSort = page.locator('header.sorting button[title="New"]')
//     const newResponse = page.waitForResponse(response => {
//         const url = new URL(response.url())
//         return url.pathname === "/api/post" && url.searchParams.get("sortBy") === "new"
//     })
//     await Promise.all([newResponse, newSort.click()])
//     await expect(newSort).toHaveClass(/\bselected\b/)
//     const refresh = page.getByRole("button", { name: "Refresh Feed" })
//     await expect(refresh).toHaveAttribute("aria-busy", "false")

//     const detailLink = posts.first().locator("a.preview-detail-link")
//     await expect(detailLink).toBeVisible()
//     await detailLink.press("Enter")
//     await expect(page).toHaveURL(/\/post\/[^/]+$/)
//     await page.goBack()
//     await page.waitForLoadState("networkidle")
//     await expect(page).toHaveURL(/\/feed\/posts$/)
//     await expect(posts.first()).toBeVisible()
//     await expect(newSort).toHaveClass(/\bselected\b/)
//     expect(documentRequests).toBe(1)

//     await expect(refresh).toBeVisible()
//     await expect(refresh).toHaveAttribute("aria-busy", "false")
//     await refresh.focus()
//     await expect(refresh).toBeFocused()
//     const [response] = await Promise.all([
//         page.waitForResponse(response => new URL(response.url()).pathname === "/api/post"),
//         page.keyboard.press("Enter"),
//     ])
//     expect(response.ok()).toBe(true)
//     expect(new URL(response.url()).searchParams.get("sortBy")).toBe("new")
// })

test.describe("inbox destinations", () => {
    test.beforeEach(async ({ authenticatedPage: page, authenticatedSession }) => {
        const user = authenticatedSession.user.id
        const items = [user, "report:removed", "account:private"].map((context, index) => ({
            id: `notification:context${index}`,
            recipient: user,
            context,
            message: "Notification destination",
            time: new Date().toISOString(),
            viewed: false,
        }))
        await page.emulateMedia({ reducedMotion: "reduce" })
        await page.route(url => url.pathname === "/api/profile/notifications", route => {
            const pageSize = Number(new URL(route.request().url()).searchParams.get("pageSize") ?? 20)
            return route.fulfill({
                json: { items: items.slice(0, pageSize), total: items.length, pageSize, offset: 0, more: items.length > pageSize },
            })
        })
    })

    test("opens profiles and rejects unsupported records", async ({ authenticatedPage: page, authenticatedSession }) => {
        const userId = extractId(authenticatedSession.user.id)
        await page.goto("/inbox")
        const inbox = page.locator("main")
        await inbox.getByText("Context", { exact: true }).click()
        await expect(page.getByText("Unable to open the notification destination.")).toBeVisible()
        await expect(page).toHaveURL(url => url.pathname === "/inbox")

        await inbox.getByText("Profile", { exact: true }).click()
        await expect(page).toHaveURL(url => url.pathname === `/user/${userId}`)
    })

    test("opens a report appeal and its original post", async ({ authenticatedPage: page, exampleData }) => {
        const post = exampleData.posts[0]
        const postId = extractId(post)
        if (!postId) throw new Error("Missing post fixture.")
        await page.route(url => url.pathname === "/api/profile/appeals/removed", route => route.fulfill({
            json: { id: "report:removed", subject: post, status: "removed", history: [] },
        }))

        await page.goto("/inbox")
        await page.locator("main").getByText("Appeal", { exact: true }).click()
        await expect(page).toHaveURL(url => url.pathname === "/appeal/removed")
        await expect(page.getByRole("heading", { name: "Appeal Removal", exact: true })).toBeVisible()
        await page.getByRole("button", { name: "View Content", exact: true }).click()
        await expect(page).toHaveURL(url => url.pathname === `/post/${postId}`)
    })
})

test("opens a reported comment at its encoded discussion anchor", async ({ page, exampleServer, exampleData }) => {
    const moderator = exampleServer.users.unassignedModerator
    const post = exampleData.posts[0]
    const postId = extractId(post)
    if (!moderator || !postId) throw new Error("Missing moderator or post fixture.")

    await seedBrowserSession(page, moderator)
    await page.route(url => url.pathname === "/api/moderator/reports", route => route.fulfill({
        json: [{
            id: "report:navigation",
            subject: { id: "comment:reported-reply", context: post },
            owner: { id: "user:report-owner", name: "Report owner" },
            topics: [],
            complaints: [],
            status: "pending",
            time: new Date().toISOString(),
            history: [],
        }],
    }))
    await page.goto("/moderator/reports")
    await page.getByText("comment:reported-reply", { exact: true }).click()
    await expect(page).toHaveURL(url =>
        url.pathname === `/post/${postId}` && url.hash === "#comment%3Areported-reply")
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

test.describe("tab strip selection", () => {
    for (const section of ["account preferences", "topic tools"]) {
        test(`keeps Back unselected in ${section}`, async ({ authenticatedPage: page, authenticatedSession, exampleData }) => {
            const id = section === "account preferences"
                ? extractId(authenticatedSession.user.id)
                : extractId(exampleData.topics[0])
            if (!id) throw new Error(`Missing ${section} fixture.`)

            const account = section === "account preferences"
            const path = account ? "/profile/preferences" : `/topic/${id}/tools/profile`
            await page.goto(`${path}?source=test#details`)

            const tabs = page.locator(".tabbed-shell > nav.tabstrip")
            const back = tabs.getByRole("link", { name: "Back", exact: true })
            await expect(back).not.toHaveClass(/\bselected\b/)
            await expect(tabs.locator("a.selected")).toHaveCount(1)
            await expect(tabs.getByRole("link", { name: account ? "Preferences" : "Profile", exact: true })).toHaveClass(/\bselected\b/)

            await back.click()
            await expect(page).toHaveURL(account ? `/user/${id}` : `/topic/${id}`)
        })
    }

    test("keeps Products selected in its nested editor", async ({ authenticatedPage: page }) => {
        await page.goto("/store/products/editor")
        const tabs = page.locator(".tabbed-shell > nav.tabstrip")
        await expect(tabs.getByRole("link", { name: "Products", exact: true })).toHaveClass(/\bselected\b/)
    })
})

test.describe("authenticated navigation", () => {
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

test("fills the viewport below a taller navbar and preserves page and subtab scrolling", async ({ authenticatedPage: page }) => {
    await page.setViewportSize({ width: 700, height: 240 })

    for (const { path, tabbed } of [
        { path: "/about", tabbed: false },
        { path: "/admin/users", tabbed: true },
    ]) {
        await page.goto(path)
        const navbar = page.locator("#app > nav.tabstrip")
        await navbar.evaluate(element => { element.style.minHeight = "6rem" })
        const main = page.locator("main.page")
        await expect.poll(() => main.evaluate(element => {
            const nav = element.parentElement?.querySelector(":scope > nav.tabstrip")
            if (!nav) throw new Error("The page has no navbar sibling.")

            const bounds = element.getBoundingClientRect()
            return Math.max(
                Math.abs(bounds.top - nav.getBoundingClientRect().bottom),
                Math.abs(bounds.bottom - window.innerHeight),
            )
        })).toBeLessThan(1)

        const scroller = tabbed ? main.locator(".tabbed-content") : main
        await expect.poll(() => scroller.evaluate(element => element.scrollHeight - element.clientHeight)).toBeGreaterThan(0)
        await scroller.hover()
        await page.mouse.wheel(0, 300)
        await expect.poll(() => scroller.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
        if (tabbed) {
            await expect(main.locator(".tabbed-shell > nav")).toBeInViewport({ ratio: 1 })
            expect(await main.evaluate(element => element.scrollTop)).toBe(0)
        }
        await expect(navbar).toBeInViewport({ ratio: 1 })
        expect(await page.evaluate(() => window.scrollY)).toBe(0)
    }
})

test("renders the About title and shared footer and navigates to Contact", async ({ page }) => {
    const response = await page.goto("/about")
    expect(response?.status()).toBe(200)
    expect(await response?.text()).toContain("<title>About Example Forum | ClassicForum</title>")
    await expect(page).toHaveURL(/\/about$/)

    await expect(page.locator("main.page article")).toBeVisible()
    const footer = page.locator("main.page > footer")
    const attribution = footer.getByText("This site is powered by ClassicForum.", { exact: true })
    await expect(attribution).toBeVisible()
    const contactLink = footer.getByRole("link", { name: "Contact", exact: true })
    await expect(contactLink).toBeVisible()
    await contactLink.click()

    await expect(page).toHaveURL(/\/contact$/)
    await expect(page).toHaveTitle("Example Forum")
    await expect(attribution).toBeVisible()
})

test("recovers from a missing page on direct and in-app navigation", async ({ page }) => {
    const missingPath = "/missing-navigation-test-page"
    const response = await page.goto(missingPath)
    expect(response?.status()).toBe(404)
    expect(response?.headers()["content-type"]).toContain("text/html")
    await expect(page).toHaveURL(missingPath)
    const heading = page.getByRole("heading", { name: "Page Not Found", exact: true })
    await expect(heading).toBeVisible()
    await expect(page.getByRole("link", { name: "Search", exact: true })).toHaveCount(0)
    expect(await response?.text()).not.toMatch(/Page not found:/i)

    await page.waitForLoadState("networkidle")
    let documentRequests = 0
    page.on("request", request => {
        if (request.resourceType() === "document") documentRequests++
    })
    const home = page.locator("article.error").getByRole("link", { name: "Home", exact: true })
    await home.click()
    await expect(page).toHaveURL("/feed/home")
    await expect(heading).toHaveCount(0)

    await page.goBack()
    await expect(page).toHaveURL(missingPath)
    await expect(heading).toBeVisible()

    await home.click()
    await expect(page).toHaveURL("/feed/home")
    await expect(heading).toHaveCount(0)
    expect(documentRequests).toBe(0)
})

test("redirects the Search shortcut with its filters intact", async ({ page }) => {
    const response = await page.goto("/search?text=hello%20world&type=thread")
    expect(response?.request().redirectedFrom()).toBeTruthy()
    const url = new URL(page.url())
    expect(url.pathname).toBe("/feed/search")
    expect(url.searchParams.get("text")).toBe("hello world")
    expect(url.searchParams.get("type")).toBe("thread")
    await expect(page.getByRole("searchbox", { name: "Filter Text" })).toHaveValue("hello world")
})