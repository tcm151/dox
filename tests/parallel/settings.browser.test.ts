import { expect, test } from "../utils/browser-fixtures"
import type { UserSettings } from "../../shared/types"

test("shows the topic Hot recency window in Admin Feeds", async ({ authenticatedPage }) => {
    await authenticatedPage.goto("/admin/settings")
    await authenticatedPage.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "feeds", exact: true })
        .click()

    const recency = authenticatedPage.locator('input[name="feeds.hot.recency"]')
    await expect(recency).toBeVisible()
})

test("shows the registration mode and expiry in Admin settings", async ({ authenticatedPage }) => {
    await authenticatedPage.goto("/admin/settings")
    const adminTab = authenticatedPage.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "admin", exact: true })
    await adminTab.focus()
    await expect(adminTab).toBeFocused()
    await authenticatedPage.keyboard.press("Enter")
    await expect(adminTab).toHaveAttribute("aria-pressed", "true")

    const registrationMode = authenticatedPage.locator('select[name="admin.registration.mode"]')
    await expect(registrationMode).toBeVisible()
    await expect(registrationMode).toHaveValue("public")
    await expect(authenticatedPage.locator('input[name="admin.registration.inviteExpiry"]')).toBeVisible()
})

test("switches Admin settings sections with the keyboard", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    const settingsNav = page.getByRole("navigation", { name: "Settings sections" })
    const feedsTab = settingsNav.getByRole("button", { name: "feeds", exact: true })

    await feedsTab.focus()
    await expect(feedsTab).toBeFocused()
    await page.keyboard.press("Enter")

    await expect(feedsTab).toHaveAttribute("aria-pressed", "true")
    await expect(page.locator('input[name="feeds.hot.recency"]')).toBeVisible()
})

test("exposes named, keyboard-operable Admin feed toggles", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    const feedsTab = page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "feeds", exact: true })
    await feedsTab.focus()
    await page.keyboard.press("Enter")

    const searchToggle = page.getByRole("checkbox", { name: "search", exact: true })
    const topicsToggle = page.getByRole("checkbox", { name: "topics", exact: true })
    const homeToggle = page.getByRole("checkbox", { name: "home", exact: true })
    await expect(searchToggle).toBeVisible()
    await expect(topicsToggle).toBeVisible()
    await expect(homeToggle).toBeVisible()

    const wasChecked = await searchToggle.isChecked()
    await searchToggle.focus()
    await expect(searchToggle).toBeFocused()
    await page.keyboard.press("Space")
    if (wasChecked) await expect(searchToggle).not.toBeChecked()
    else await expect(searchToggle).toBeChecked()

    await page.getByRole("button", { name: "Cancel" }).click()
    if (wasChecked) await expect(searchToggle).toBeChecked()
    else await expect(searchToggle).not.toBeChecked()
})

test("toggles and cancels an unsaved preference", async ({ authenticatedPage }) => {
    await authenticatedPage.goto("/profile/preferences")

    const homeFeed = authenticatedPage.locator('select[name="feed.type"]')
    const feedSort = authenticatedPage.locator('select[name="feed.sort"]')
    const commentSort = authenticatedPage.locator('select[name="comments.sort"]')
    await expect(homeFeed).toHaveValue("popular")
    await expect(feedSort).toHaveValue("hot")
    await expect(commentSort).toHaveValue("hot")
    await expect(homeFeed).toBeEnabled()
    await homeFeed.selectOption("mutuals")
    await feedSort.selectOption("top")
    await commentSort.selectOption("new")

    const animationToggle = authenticatedPage.getByRole("checkbox", { name: "enable animations", exact: true })
    await expect(animationToggle).toBeChecked()
    await animationToggle.focus()
    await expect(animationToggle).toBeFocused()
    await authenticatedPage.keyboard.press("Space")
    await expect(animationToggle).not.toBeChecked()

    await authenticatedPage.getByRole("button", { name: "Cancel" }).click()
    await expect(animationToggle).toBeChecked()
    await expect(homeFeed).toHaveValue("popular")
    await expect(feedSort).toHaveValue("hot")
    await expect(commentSort).toHaveValue("hot")
})

test("saves feed and comment defaults from Preferences", async ({ authenticatedPage: page }) => {
    let savedSettings: UserSettings | undefined
    await page.route(url => new URL(url).pathname === "/api/profile/settings/update", async (route) => {
        expect(route.request().method()).toBe("PUT")
        savedSettings = await route.request().postDataJSON() as UserSettings
        await route.fulfill({ status: 200, json: savedSettings })
    })

    await page.goto("/profile/preferences")
    await expect(page.locator('select[name="feed.type"]')).toBeEnabled()
    await page.locator('select[name="feed.type"]').selectOption("following")
    await page.locator('select[name="feed.sort"]').selectOption("top")
    await page.locator('select[name="comments.sort"]').selectOption("new")
    await page.getByRole("button", { name: "Save" }).click()

    await expect.poll(() => savedSettings?.feed.type).toBe("following")
    expect(savedSettings?.feed.sort).toBe("top")
    expect(savedSettings?.comments.sort).toBe("new")
})

test("uses defaults while logged out and reloads preferences after login", async ({ authenticatedPage: page }) => {
    const session = await page.evaluate(() => ({
        user: JSON.parse(sessionStorage.getItem("user") ?? "null"),
        token: JSON.parse(localStorage.getItem("tokens") ?? "{}").access,
    }))
    let preferenceRequests = 0

    await page.route(url => new URL(url).pathname === "/api/profile/settings", async (route) => {
        if (route.request().method() !== "GET") {
            await route.continue()
            return
        }

        preferenceRequests++
        const response = await route.fetch()
        const settings = await response.json() as {
            privacy: { profile: string }
            ui: { hoverAnimations: boolean }
            feed: { type: string, sort: string }
            comments: { sort: string }
        }
        settings.privacy.profile = "members"
        settings.ui.hoverAnimations = false
        settings.feed.type = "following"
        settings.feed.sort = "top"
        settings.comments.sort = "new"
        await route.fulfill({ response, json: settings })
    })
    await page.route(url => new URL(url).pathname === "/api/profile/login", async (route) => {
        await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ user: session.user, tokens: { access: session.token } }),
        })
    })

    await page.goto("/profile/preferences")
    await expect.poll(() => preferenceRequests).toBe(1)
    await expect(page.locator("html")).toHaveAttribute("data-hover-animations", "false")
    await expect(page.locator('select[name="feed.type"]')).toHaveValue("following")
    await expect(page.locator('select[name="feed.sort"]')).toHaveValue("top")
    await expect(page.locator('select[name="comments.sort"]')).toHaveValue("new")

    await page.locator('nav button[title="Logout"]').click({ button: "right" })
    await expect(page).toHaveURL(/\/feed\/home$/)
    await expect(page.locator("nav").getByText("Login", { exact: true })).toBeVisible()
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("authenticated"))).toBe("false")
    await expect.poll(() => preferenceRequests).toBe(1)
    await expect(page.locator("html")).toHaveAttribute("data-hover-animations", "true")
    await expect(page.locator('button[title="Hot"]')).toHaveClass(/\bselected\b/)

    await page.locator("nav").getByText("Login", { exact: true }).click()
    const loginDialog = page.getByRole("dialog", { name: "Login", exact: true })
    await loginDialog.getByRole("textbox", { name: "Username", exact: true }).fill(session.user.name)
    await loginDialog.getByLabel("Password", { exact: true }).fill("test")
    await loginDialog.getByRole("button", { name: "Login", exact: true }).click()

    await expect.poll(() => preferenceRequests).toBe(2)
    await expect(page.locator("html")).toHaveAttribute("data-hover-animations", "false")
    await expect(page.getByRole("button", { name: "following", exact: true })).toBeVisible()
    await expect(page.locator('button[title="Top"]')).toHaveClass(/\bselected\b/)
})

for (const path of ["/profile/preferences", "/profile/filters"]) {
    test(`retries failed preference loading on ${path}`, async ({ authenticatedPage: page }) => {
        let attempts = 0
        let releaseFailure!: () => void
        const failureGate = new Promise<void>((resolve) => {
            releaseFailure = resolve
        })

        await page.route(url => new URL(url).pathname === "/api/profile/settings", async (route) => {
            if (route.request().method() !== "GET") {
                await route.continue()
                return
            }

            attempts++
            if (attempts === 1) {
                await failureGate
                await route.fulfill({
                    status: 400,
                    contentType: "application/json",
                    body: JSON.stringify({ statusCode: 503, statusMessage: "Simulated preference load failure" }),
                })
                return
            }
            await route.continue()
        })

        try {
            await page.goto(path)
            await expect.poll(() => attempts).toBe(1)
            const control = path.endsWith("/filters")
                ? page.locator('select[name="profile.audience"]')
                : page.locator('input[name="ui.hoverAnimations"]')
            await expect(control).toBeDisabled()
            await expect(page.getByRole("button", { name: "Cancel" })).toBeDisabled()

            releaseFailure()
            await expect(page.getByRole("button", { name: "Cancel" })).toBeEnabled()
            await expect(page.getByRole("button", { name: "Save" })).toBeDisabled()
            await expect(page.getByRole("alert")).toHaveText("Failed to load preferences. Use Cancel to try again.")
            await page.getByRole("button", { name: "Cancel" }).click()
            await expect.poll(() => attempts).toBe(2)
            await expect(control).toBeEnabled()
            await expect(page.getByRole("button", { name: "Save" })).toBeEnabled()
        }
        finally {
            releaseFailure()
        }
    })
}

test("opens and dismisses a settings confirmation through the event bus", async ({ authenticatedPage }) => {
    await authenticatedPage.goto("/profile/misc")
    await authenticatedPage.getByRole("button", { name: /Sign Out Everywhere/ }).click()

    const confirmation = authenticatedPage.getByRole("heading", { name: "Sign Out Everywhere?" })
    await expect(confirmation).toBeVisible()
    await authenticatedPage.getByRole("button", { name: "No", exact: true }).click()
    await expect(confirmation).toBeHidden()
    await expect(authenticatedPage.locator("nav").getByText("TestAdmin", { exact: true })).toBeVisible()
})

test("exposes focusable, named preference controls to assistive technology", async ({ authenticatedPage: page }) => {
    await page.goto("/profile/preferences")

    const animationToggle = page.getByRole("checkbox", { name: "enable animations" })
    await expect(animationToggle).toBeChecked()
    await expect(animationToggle).toBeEnabled()
    await animationToggle.focus()
    await expect(animationToggle).toBeFocused()
    await page.keyboard.press("Space")
    await expect(animationToggle).not.toBeChecked()
    await page.getByRole("button", { name: "Cancel" }).click()
    await expect(animationToggle).toBeChecked()

    await expect(page.getByRole("checkbox", { name: "in app notifications" })).toBeVisible()
    await expect(page.getByRole("checkbox", { name: "email notifications" })).toBeVisible()
    await expect(page.getByRole("spinbutton", { name: "hint duration" })).toBeVisible()
})
