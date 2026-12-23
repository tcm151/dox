import { expect, test } from "../utils/browser-fixtures"
import type { AppSettings, UserSettings } from "../../shared/types"
import type { UpdateUserSettingsRequest } from "../../shared/types/requests"

test("shows the topic Hot recency window in Admin Feeds", async ({ authenticatedPage }) => {
    await authenticatedPage.goto("/admin/settings")
    const feedsTab = authenticatedPage.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "Feeds", exact: true })

    await expect(feedsTab).toHaveAttribute("aria-pressed", "true")
    const recency = authenticatedPage.locator('input[name="feeds.hot.recency"]')
    await expect(recency).toBeVisible()
})

test("groups visibility and moderation separately from admin settings", async ({ authenticatedPage }) => {
    await authenticatedPage.goto("/admin/settings")
    const navigation = authenticatedPage.getByRole("navigation", { name: "Settings sections" })
    const moderationTab = navigation.getByRole("button", { name: "Moderation", exact: true })
    await moderationTab.click()

    await expect(authenticatedPage.locator('select[name="content.visibility.spoiler"]')).toBeVisible()
    await expect(authenticatedPage.locator('input[name="moderation.slowModes"]')).toBeVisible()
    await expect(authenticatedPage.locator('input[name="email.support"]')).not.toBeVisible()

    const registrationTab = authenticatedPage.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "Admin", exact: true })
    await registrationTab.focus()
    await expect(registrationTab).toBeFocused()
    await authenticatedPage.keyboard.press("Enter")
    await expect(registrationTab).toHaveAttribute("aria-pressed", "true")

    await expect(authenticatedPage.locator('input[name="email.support"]')).toBeVisible()
    const registrationMode = authenticatedPage.locator('select[name="admin.registration.mode"]')
    await expect(registrationMode).toBeVisible()
    await expect(registrationMode).toHaveValue("public")
    const inviteExpiry = authenticatedPage.locator('input[name="admin.registration.inviteExpiry"]')
    await expect(inviteExpiry).not.toBeVisible()
    await registrationMode.selectOption("invite")
    await expect(inviteExpiry).toBeVisible()
})

test("turning off Store disables checkout until it is explicitly re-enabled", async ({ authenticatedPage: page }) => {
    let savedSettings: AppSettings | undefined
    let updateRequests = 0
    await page.route(url => new URL(url).pathname === "/api/admin/settings/default/update", async (route) => {
        updateRequests++
        savedSettings = await route.request().postDataJSON() as AppSettings
        await route.fulfill({ status: 200, json: savedSettings })
    })
    await page.route(url => new URL(url).pathname === "/api/settings/default", async (route) => {
        if (savedSettings) {
            await route.fulfill({ status: 200, json: savedSettings })
            return
        }
        const response = await route.fetch()
        const settings = await response.json() as AppSettings
        settings.tokens.enabled = false
        settings.payments.store.enabled = true
        settings.payments.checkout.enabled = true
        await route.fulfill({ response, json: settings })
    })

    await page.goto("/admin/settings")
    await page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "Payments", exact: true })
        .click()

    const store = page.getByRole("checkbox", { name: "enable Store", exact: true })
    const checkout = page.getByRole("checkbox", { name: "enable checkout", exact: true })
    const confirmation = page.getByRole("dialog", { name: "Save Payment Settings?" })
    const save = page.getByRole("button", { name: "Save", exact: true })
    await expect(checkout).toBeVisible()
    await expect(checkout).toBeChecked()

    await store.locator("..").click()
    await expect(checkout).toHaveCount(0)
    await expect(confirmation).toHaveCount(0)
    await save.click()
    await expect(confirmation).toContainText("turn off Checkout")
    expect(updateRequests).toBe(0)
    await confirmation.getByRole("button", { name: "No", exact: true }).click()
    await expect(confirmation).toBeHidden()
    await expect(store).not.toBeChecked()
    expect(updateRequests).toBe(0)

    await save.click()
    await expect(confirmation).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(confirmation).toBeHidden()
    expect(updateRequests).toBe(0)

    await save.click()
    await confirmation.getByRole("button", { name: "Yes", exact: true }).click()
    await expect(confirmation).toBeHidden()
    await expect.poll(() => savedSettings?.payments.store.enabled).toBe(false)
    await expect.poll(() => savedSettings?.payments.checkout.enabled).toBe(false)
    expect(updateRequests).toBe(1)

    await store.check()
    await expect(checkout).toBeVisible()
    await expect(checkout).not.toBeChecked()
    await checkout.check()
    await save.click()
    await expect(confirmation).toContainText("Enable the Store")
    await expect(confirmation).toContainText("Allow new Checkouts")
    expect(updateRequests).toBe(1)
    await confirmation.getByRole("button", { name: "Yes", exact: true }).click()
    await expect(confirmation).toBeHidden()

    await expect.poll(() => savedSettings?.payments.checkout.enabled).toBe(true)
    await expect.poll(() => savedSettings?.payments.store.enabled).toBe(true)
    expect(updateRequests).toBe(2)
})

test("confirms token package and membership sales changes in one save", async ({ authenticatedPage: page }) => {
    const updates: AppSettings[] = []
    await page.route(url => url.pathname === "/api/settings/default", async route => {
        const response = await route.fetch()
        const settings = await response.json() as AppSettings
        settings.tokens.enabled = true
        settings.payments.store.enabled = true
        settings.payments.products.enabled = false
        settings.payments.subscriptions.enabled = false
        await route.fulfill({ response, json: settings })
    })
    await page.route(url => url.pathname === "/api/admin/settings/default/update", async route => {
        const settings = route.request().postDataJSON() as AppSettings
        updates.push(settings)
        await route.fulfill({ json: settings })
    })

    await page.goto("/admin/settings")
    await page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "Payments", exact: true })
        .click()
    await page.getByRole("checkbox", { name: "enable token product sales", exact: true }).check()
    await page.getByRole("checkbox", { name: "enable subscriptions", exact: true }).check()
    await page.getByRole("button", { name: "Save", exact: true }).click()

    const confirmation = page.getByRole("dialog", { name: "Save Payment Settings?" })
    await expect(confirmation).toContainText("Enable token packages")
    await expect(confirmation).toContainText("Enable membership offers")
    expect(updates).toEqual([])
    await confirmation.getByRole("button", { name: "Yes", exact: true }).click()
    await expect(confirmation).toBeHidden()
    expect(updates).toHaveLength(1)
    expect(updates[0]?.payments).toMatchObject({
        products: { enabled: true },
        subscriptions: { enabled: true },
    })
})

test("keeps a confirmed payment save busy until the payment error is returned", async ({ authenticatedPage: page }) => {
    const message = "Resolve outstanding token checkouts and pending paid token credits before disabling token use."
    let releaseResponse!: () => void
    const responseGate = new Promise<void>((resolve) => {
        releaseResponse = resolve
    })
    await page.route(url => new URL(url).pathname === "/api/admin/settings/default/update", async route => {
        await responseGate
        await route.fulfill({
            status: 409,
            json: { statusCode: 409, statusMessage: message },
        })
    })

    try {
        await page.goto("/admin/settings")
        await page.getByRole("navigation", { name: "Settings sections" })
            .getByRole("button", { name: "Payments", exact: true })
            .click()
        const tokenEconomy = page.getByRole("checkbox", { name: "enable token economy", exact: true })
        await tokenEconomy.locator("..").click()
        await expect(tokenEconomy).not.toBeChecked()
        const save = page.getByRole("button", { name: "Save", exact: true })
        await save.click()
        const confirmation = page.getByRole("dialog", { name: "Save Payment Settings?" })
        await expect(confirmation).toContainText("Existing wallet balances are kept")
        const accept = confirmation.getByRole("button", { name: "Yes", exact: true })
        await accept.click()
        await expect(accept).toBeDisabled()
        await expect(accept).toHaveAttribute("aria-busy", "true")

        releaseResponse()
        await expect(confirmation).toBeHidden()
        await expect(page.getByText(message, { exact: true })).toBeVisible()
        await expect(save).toBeEnabled()
        await expect(tokenEconomy).not.toBeChecked()
    }
    finally {
        releaseResponse()
    }
})

test("places media upload charging under Payments", async ({ authenticatedPage: page }) => {
    await page.route(url => new URL(url).pathname === "/api/settings/default", async (route) => {
        const response = await route.fetch()
        const settings = await response.json() as AppSettings
        settings.tokens.enabled = true
        settings.payments.store.enabled = true
        await route.fulfill({ response, json: settings })
    })

    await page.goto("/admin/settings")
    const navigation = page.getByRole("navigation", { name: "Settings sections" })

    await navigation.getByRole("button", { name: "Submissions", exact: true }).click()
    await expect(page.locator('input[name="media.tokens.enabled"]')).toHaveCount(0)

    await navigation.getByRole("button", { name: "Payments", exact: true }).click()
    await expect(page.locator('input[name="media.tokens.enabled"]')).toBeVisible()
})

test("uses subscriptions as the only membership sales setting", async ({ authenticatedPage: page }) => {
    await page.route(url => new URL(url).pathname === "/api/settings/default", async (route) => {
        const response = await route.fetch()
        const settings = await response.json() as AppSettings
        settings.tokens.enabled = false
        settings.payments.store.enabled = true
        await route.fulfill({ response, json: settings })
    })

    await page.goto("/admin/settings")
    await page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "Payments", exact: true })
        .click()

    await expect(page.getByRole("checkbox", { name: "enable token product sales", exact: true })).toHaveCount(0)
    await expect(page.getByRole("checkbox", { name: "enable subscriptions", exact: true })).toBeVisible()
    await expect(page.getByRole("checkbox", { name: "enable memberships", exact: true })).toHaveCount(0)
})

test("lists Admin settings in related sections", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    const navigation = page.getByRole("navigation", { name: "Settings sections" })

    await expect(navigation.getByRole("heading")).toHaveCount(0)
    await expect(navigation.getByRole("button")).toHaveText([
        "Feeds", "Submissions", "Appearance", "Moderation",
        "Publishing", "Payments", "Information", "Admin",
    ])
})

test("keeps submission, feed, and moderation controls in their sections", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    const navigation = page.getByRole("navigation", { name: "Settings sections" })

    await navigation.getByRole("button", { name: "Submissions", exact: true }).click()
    await page.getByRole("checkbox", { name: "enable posts", exact: true }).check()
    await expect(page.locator('input[name="feeds.posts"]')).toHaveCount(0)
    const images = page.getByRole("checkbox", { name: "enable image uploads", exact: true })
    await expect(images).toBeVisible()
    await images.check()
    await page.getByRole("checkbox", { name: "enable galleries", exact: true }).check()
    await expect(page.locator('input[name="feeds.images"]')).toHaveCount(0)

    await navigation.getByRole("button", { name: "Feeds", exact: true }).click()
    await expect(page.locator('input[name="feeds.posts"]')).toBeVisible()
    await expect(page.locator('input[name="feeds.images"]')).toBeVisible()
    await expect(page.getByRole("checkbox", { name: "enable voting", exact: true })).toHaveCount(0)

    await navigation.getByRole("button", { name: "Moderation", exact: true }).click()
    await expect(page.getByRole("checkbox", { name: "enable voting", exact: true })).toBeVisible()
})

test("saves the publication feature setting from Publishing", async ({ authenticatedPage: page }) => {
    let savedSettings: AppSettings | undefined
    await page.route(url => new URL(url).pathname === "/api/admin/settings/default/update", async (route) => {
        savedSettings = await route.request().postDataJSON() as AppSettings
        await route.fulfill({ status: 200, json: savedSettings })
    })
    await page.route(url => new URL(url).pathname === "/api/settings/default", async (route) => {
        if (savedSettings) {
            await route.fulfill({ status: 200, json: savedSettings })
            return
        }
        const response = await route.fetch()
        const settings = await response.json() as AppSettings
        settings.publications.enabled = false
        await route.fulfill({ response, json: settings })
    })

    await page.goto("/admin/settings")
    await page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "Publishing", exact: true })
        .click()

    const publications = page.getByRole("checkbox", { name: "enable publications", exact: true })
    await expect(publications).not.toBeChecked()
    await publications.check()
    await page.getByRole("button", { name: "Save" }).click()

    await expect.poll(() => savedSettings?.publications.enabled).toBe(true)
    await expect(page.getByRole("dialog", { name: "Save Payment Settings?" })).toHaveCount(0)
    await expect(publications).toBeChecked()
})

test("hides dependent voting and anonymous feedback settings when disabled", async ({ authenticatedPage: page }) => {
    await page.route(url => new URL(url).pathname === "/api/settings/default", async (route) => {
        const response = await route.fetch()
        const settings = await response.json() as AppSettings
        settings.voting.enabled = false
        settings.misc.feedback.enabled = false
        await route.fulfill({ response, json: settings })
    })

    await page.goto("/admin/settings")
    const navigation = page.getByRole("navigation", { name: "Settings sections" })

    await navigation.getByRole("button", { name: "Moderation", exact: true }).click()
    const voting = page.getByRole("checkbox", { name: "enable voting", exact: true })
    await expect(voting).not.toBeChecked()
    await expect(page.getByRole("checkbox", { name: "misleading votes", exact: true })).not.toBeVisible()
    await expect(page.getByRole("checkbox", { name: "negative votes", exact: true })).not.toBeVisible()

    await navigation.getByRole("button", { name: "Admin", exact: true }).click()
    const feedback = page.getByRole("checkbox", { name: "enable feedback", exact: true })
    const anonymous = page.getByRole("checkbox", { name: "allow anonymous feedback", exact: true })
    await expect(feedback).not.toBeChecked()
    await expect(anonymous).not.toBeVisible()
    await feedback.check()
    await expect(anonymous).toBeVisible()
})

test("saves appearance colors and discards canceled changes", async ({ authenticatedPage: page }) => {
    let savedSettings: AppSettings | undefined
    await page.route(url => new URL(url).pathname === "/api/admin/settings/default/update", async (route) => {
        savedSettings = await route.request().postDataJSON() as AppSettings
        await route.fulfill({ status: 200, json: savedSettings })
    })
    await page.route(url => new URL(url).pathname === "/api/settings/default", async (route) => {
        if (!savedSettings) {
            await route.continue()
            return
        }
        await route.fulfill({ status: 200, json: savedSettings })
    })

    await page.goto("/admin/settings")
    const settingsNav = page.getByRole("navigation", { name: "Settings sections" })
    await settingsNav.getByRole("button", { name: "Appearance", exact: true }).click()

    const primary = page.locator('input[name="appearance.colors.primary"]')
    const success = page.locator('input[name="appearance.colors.success"]')
    const dark = page.locator('input[name="appearance.colors.dark"]')
    const light = page.locator('input[name="appearance.colors.light"]')
    const initialSuccess = await success.inputValue()

    await success.fill("#123abc")
    await page.getByRole("button", { name: "Cancel", exact: true }).click()
    await expect(success).toHaveValue(initialSuccess)
    expect(savedSettings).toBeUndefined()

    await primary.fill("#ff94f1")
    await success.fill("#123abc")
    await dark.fill("#123456")
    await light.fill("#EEEEEE")
    await page.getByRole("button", { name: "Save" }).click()
    await expect.poll(() => savedSettings?.appearance.colors.primary).toBe("#ff94f1")
    await expect.poll(() => savedSettings?.appearance.colors.success).toBe("#123abc")
    await expect.poll(() => savedSettings?.appearance.colors.dark).toBe("#123456")
    await expect.poll(() => savedSettings?.appearance.colors.light).toBe("#EEEEEE")

    await page.reload()
    await page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "Appearance", exact: true })
        .click()
    await expect(primary).toHaveValue("#ff94f1")
    await expect(success).toHaveValue("#123abc")
    await expect(dark).toHaveValue("#123456")
    await expect(light).toHaveValue("#EEEEEE")
})

test("resets unsaved appearance colors to defaults", async ({ authenticatedPage: page }) => {
    let updateRequests = 0
    await page.route(url => new URL(url).pathname === "/api/admin/settings/default/update", async (route) => {
        updateRequests++
        await route.continue()
    })

    await page.goto("/admin/settings")
    await page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "Appearance", exact: true })
        .click()

    const defaults = {
        primary: "#2D2E42",
        secondary: "#6A6C77",
        link: "#78C3FB",
        info: "#8783D1",
        success: "#1FAD83",
        warning: "#FFBF1A",
        danger: "#F55D3E",
        light: "#FAFAFA",
        dark: "#2D2E42",
    }

    const mode = page.locator('select[name="appearance.mode"]')
    await mode.selectOption("dark")
    for (const color of Object.keys(defaults)) {
        await page.getByLabel(`${color} hex value`, { exact: true }).fill("#123456")
    }

    await page.getByRole("button", { name: "Reset", exact: true }).click()
    for (const [color, value] of Object.entries(defaults)) {
        await expect(page.getByLabel(`${color} hex value`, { exact: true })).toHaveValue(value)
        await expect(page.getByLabel(`${color} color picker`, { exact: true })).toHaveValue(value.toLowerCase())
    }
    await expect(mode).toHaveValue("dark")
    expect(updateRequests).toBe(0)
})

test.describe("color mode preferences", () => {
    test("exposes the admin color mode defaults and user-switch permission", async ({ authenticatedPage: page }) => {
        await page.goto("/admin/settings")
        await page.getByRole("navigation", { name: "Settings sections" })
            .getByRole("button", { name: "Appearance", exact: true })
            .click()

        const mode = page.locator('select[name="appearance.mode"]')
        const allowModeSwitch = page.getByRole("checkbox", { name: "allow user mode switching" })
        await expect(mode).toHaveValue("light")
        await expect(allowModeSwitch).toBeChecked()

        await mode.selectOption("dark")
        await page.locator("label.toggle").filter({ has: allowModeSwitch }).click()
        await expect(mode).toHaveValue("dark")
        await expect(allowModeSwitch).not.toBeChecked()

        await page.getByRole("button", { name: "Cancel" }).click()
        await expect(mode).toHaveValue("light")
        await expect(allowModeSwitch).toBeChecked()
    })

    test("applies the admin default mode and persists account color mode preferences", async ({ authenticatedPage: page }) => {
        let siteMode: "light" | "dark" = "dark"
        let allowModeSwitch = true
        let userMode: UserSettings["ui"]["colorMode"] = "default"
        let currentSettings: UserSettings | undefined

        await page.route(url => new URL(url).pathname === "/api/settings/default", async (route) => {
            const response = await route.fetch()
            const settings = await response.json() as AppSettings
            settings.appearance.mode = siteMode
            settings.appearance.allowModeSwitch = allowModeSwitch
            await route.fulfill({ response, json: settings })
        })
        await page.route(url => new URL(url).pathname === "/api/profile/settings", async (route) => {
            if (route.request().method() !== "GET") {
                await route.continue()
                return
            }

            const response = await route.fetch()
            const settings = await response.json() as UserSettings
            settings.ui.colorMode = userMode
            currentSettings = settings
            await route.fulfill({ response, json: settings })
        })
        await page.route(url => new URL(url).pathname === "/api/profile/settings/update", async (route) => {
            if (!currentSettings) throw new Error("Preferences must be loaded before saving.")
            const settings = route.request().postDataJSON() as UpdateUserSettingsRequest
            userMode = settings.ui.colorMode
            await route.fulfill({
                status: 200,
                json: { ...currentSettings, ...settings, content: { ...currentSettings.content, ...settings.content } },
            })
        })

        await page.goto("/profile/preferences")
        const mode = page.locator('select[name="ui.colorMode"]')
        await expect(page.locator("html")).toHaveAttribute("data-color-mode", "dark")
        await expect(mode).toHaveValue("default")

        await mode.selectOption("light")
        await expect(page.locator("html")).toHaveAttribute("data-color-mode", "light")
        await page.getByRole("button", { name: "Save" }).click()
        await expect.poll(() => userMode).toBe("light")

        await page.reload()
        await expect(page.locator("html")).toHaveAttribute("data-color-mode", "light")
        await expect(page.locator('select[name="ui.colorMode"]')).toHaveValue("light")

        await page.locator('select[name="ui.colorMode"]').selectOption("default")
        await page.getByRole("button", { name: "Save" }).click()
        await expect(page.locator("html")).toHaveAttribute("data-color-mode", "dark")
        await expect.poll(() => userMode).toBe("default")

        siteMode = "dark"
        allowModeSwitch = false
        userMode = "light"
        await page.reload()
        await expect(page.locator("html")).toHaveAttribute("data-color-mode", "dark")
        await expect(page.locator('select[name="ui.colorMode"]')).toHaveCount(0)
    })
})

