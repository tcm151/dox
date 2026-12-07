import { expect, test } from "../utils/browser-fixtures"
import type { AppSettings, UserSettings } from "../../shared/types"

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

test("shows and saves the checkout setting in Admin payments", async ({ authenticatedPage: page }) => {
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
    await page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "payments", exact: true })
        .click()

    const checkout = page.getByRole("checkbox", { name: "enable checkout", exact: true })
    await expect(checkout).toBeVisible()
    await expect(checkout).not.toBeChecked()
    await checkout.check()
    await page.getByRole("button", { name: "Save" }).click()

    await expect.poll(() => savedSettings?.payments.checkout.enabled).toBe(true)
})

test("matches the previous semantic shade palette in both color modes", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")

    const readShades = (mode: "light" | "dark") => page.locator("html").evaluate((root, colorMode) => {
        root.setAttribute("data-color-mode", colorMode)
        const probe = document.createElement("span")
        root.append(probe)
        const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
        if (!context) {
            throw new Error("Unable to create a canvas context for color normalization")
        }

        const shades = [
            "link-light", "link-dark",
            "info-light", "info-dark",
            "success-light", "success-dark",
            "warning-light", "warning-dark",
            "danger-light", "danger-dark",
        ]
        const values: Record<string, string> = {}
        for (const shade of shades) {
            probe.style.color = `var(--${shade})`
            context.fillStyle = getComputedStyle(probe).color
            context.fillRect(0, 0, 1, 1)
            const [red, green, blue] = context.getImageData(0, 0, 1, 1).data
            values[shade] = `#${[red, green, blue]
                .map(channel => channel.toString(16).padStart(2, "0"))
                .join("")}`
        }
        probe.remove()
        return values
    }, mode)

    expect(await readShades("light")).toEqual({
        "link-light": "#d0eafe",
        "link-dark": "#033f6c",
        "info-light": "#dbdaf1",
        "info-dark": "#19173e",
        "success-light": "#bef3e4",
        "success-dark": "#06231a",
        "warning-light": "#ffecba",
        "warning-dark": "#d39800",
        "danger-light": "#fdd7cf",
        "danger-dark": "#921f08",
    })
    expect(await readShades("dark")).toEqual({
        "link-light": "#033f6c",
        "link-dark": "#d0eafe",
        "info-light": "#19173e",
        "info-dark": "#dbdaf1",
        "success-light": "#06231a",
        "success-dark": "#bef3e4",
        "warning-light": "#d39800",
        "warning-dark": "#ffecba",
        "danger-light": "#921f08",
        "danger-dark": "#fdd7cf",
    })
})

test("saves appearance colors and applies them without leaking drafts", async ({ authenticatedPage: page }) => {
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
    await settingsNav.getByRole("button", { name: "appearance", exact: true }).click()

    for (const color of ["primary", "secondary", "link", "info", "success", "warning", "danger"]) {
        await expect(page.getByLabel(`${color} color picker`, { exact: true })).toBeVisible()
        await expect(page.getByLabel(`${color} hex value`, { exact: true })).toBeVisible()
    }
    await expect(page.getByLabel("light color picker", { exact: true })).toBeVisible()
    await expect(page.getByLabel("light hex value", { exact: true })).toBeVisible()
    await expect(page.getByLabel("dark color picker", { exact: true })).toBeVisible()
    await expect(page.getByLabel("dark hex value", { exact: true })).toBeVisible()

    const success = page.getByLabel("success hex value", { exact: true })
    const successPicker = page.getByLabel("success color picker", { exact: true })
    const initialColor = await success.inputValue()
    const dark = page.getByLabel("dark hex value", { exact: true })
    const initialDark = await dark.inputValue()
    const initialDarkShade = await page.locator("html").evaluate(element =>
        getComputedStyle(element).getPropertyValue("--dark-1").trim(),
    )
    const light = page.getByLabel("light hex value", { exact: true })
    const initialLight = await light.inputValue()
    const initialLightShade = await page.locator("html").evaluate(element =>
        getComputedStyle(element).getPropertyValue("--light-1").trim(),
    )
    await expect(successPicker).toHaveValue(initialColor.toLowerCase())
    const initialRootColor = await page.locator("html").evaluate(element =>
        getComputedStyle(element).getPropertyValue("--success").trim(),
    )
    const initialDerivedShade = await page.locator("html").evaluate(element =>
        getComputedStyle(element).getPropertyValue("--success-light").trim(),
    )

    await success.fill("#123abc")
    await expect(successPicker).toHaveValue("#123abc")
    await successPicker.evaluate((element) => {
        const picker = element as HTMLInputElement
        picker.value = "#345678"
        picker.dispatchEvent(new Event("input", { bubbles: true }))
        picker.dispatchEvent(new Event("change", { bubbles: true }))
    })
    await expect(success).toHaveValue("#345678")
    await expect.poll(() => page.locator("html").evaluate(element =>
        getComputedStyle(element).getPropertyValue("--success").trim(),
    )).toBe(initialRootColor)
    await page.getByRole("button", { name: "Cancel" }).click()
    await expect(success).toHaveValue(initialColor)

    await dark.fill("#123456")
    await expect.poll(() => page.locator("html").evaluate(element =>
        getComputedStyle(element).getPropertyValue("--dark").trim(),
    )).toBe(initialDark)
    await page.getByRole("button", { name: "Cancel" }).click()
    await expect(dark).toHaveValue(initialDark)

    await light.fill("#EEEEEE")
    await expect.poll(() => page.locator("html").evaluate(element =>
        getComputedStyle(element).getPropertyValue("--light").trim(),
    )).toBe(initialLight)
    await page.getByRole("button", { name: "Cancel" }).click()
    await expect(light).toHaveValue(initialLight)

    const primary = page.getByLabel("primary hex value", { exact: true })
    await primary.fill("#ff94f1")
    await success.fill("#123abc")
    await dark.fill("#123456")
    await light.fill("#EEEEEE")
    await page.getByRole("button", { name: "Save" }).click()
    await expect.poll(() => savedSettings?.appearance.colors.primary).toBe("#ff94f1")
    await expect.poll(() => savedSettings?.appearance.colors.success).toBe("#123abc")
    await expect.poll(() => savedSettings?.appearance.colors.dark).toBe("#123456")
    await expect.poll(() => savedSettings?.appearance.colors.light).toBe("#EEEEEE")
    await expect.poll(() => page.locator("html").evaluate(element =>
        getComputedStyle(element).getPropertyValue("--success").trim(),
    )).toBe("#123abc")
    await expect.poll(() => page.locator("html").evaluate(element =>
        getComputedStyle(element).getPropertyValue("--success-light").trim(),
    )).not.toBe(initialDerivedShade)
    await expect.poll(() => page.locator("html").evaluate(element =>
        getComputedStyle(element).getPropertyValue("--dark").trim(),
    )).toBe("#123456")
    await expect.poll(() => page.locator("html").evaluate(element =>
        getComputedStyle(element).getPropertyValue("--dark-1").trim(),
    )).not.toBe(initialDarkShade)
    await expect.poll(() => page.locator("html").evaluate(element =>
        getComputedStyle(element).getPropertyValue("--light").trim(),
    )).toBe("#EEEEEE")
    await expect.poll(() => page.locator("html").evaluate(element =>
        getComputedStyle(element).getPropertyValue("--light-1").trim(),
    )).not.toBe(initialLightShade)
    await expect.poll(() => page.locator("html").evaluate(element =>
        getComputedStyle(element).getPropertyValue("--primary-contrast").trim(),
    )).toBe("#123456")

    await primary.fill("#123abc")
    await page.getByRole("button", { name: "Save" }).click()
    await expect.poll(() => savedSettings?.appearance.colors.primary).toBe("#123abc")
    await expect.poll(() => page.locator(".tabbed-shell > nav.tabstrip").evaluate(element =>
        getComputedStyle(element).backgroundColor,
    )).toBe("rgb(18, 58, 188)")
    await expect.poll(() => page.locator("html").evaluate(element =>
        getComputedStyle(element).getPropertyValue("--primary-contrast").trim(),
    )).toBe("#EEEEEE")

    await page.reload()
    await page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "appearance", exact: true })
        .click()
    await expect(page.getByLabel("primary hex value", { exact: true })).toHaveValue("#123abc")
    await expect.poll(() => page.locator("html").evaluate(element => ({
        primary: getComputedStyle(element).getPropertyValue("--primary").trim(),
        light: getComputedStyle(element).getPropertyValue("--light").trim(),
        dark: getComputedStyle(element).getPropertyValue("--dark").trim(),
    }))).toEqual({
        primary: "#123abc",
        light: "#EEEEEE",
        dark: "#123456",
    })
})

test("resets unsaved appearance colors to defaults", async ({ authenticatedPage: page }) => {
    let updateRequests = 0
    await page.route(url => new URL(url).pathname === "/api/admin/settings/default/update", async (route) => {
        updateRequests++
        await route.continue()
    })

    await page.goto("/admin/settings")
    await page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "appearance", exact: true })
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

test("keeps box surfaces and text readable across color modes", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    const root = page.locator("html")
    const box = page.locator(".settings-panel.box")

    await root.evaluate(element => element.setAttribute("data-color-mode", "light"))
    await expect.poll(() => box.evaluate(element => getComputedStyle(element).backgroundColor))
        .toBe("rgb(250, 250, 250)")
    await expect.poll(() => box.evaluate(element => getComputedStyle(element).color))
        .toBe("rgb(45, 46, 66)")

    await root.evaluate(element => element.setAttribute("data-color-mode", "dark"))
    await expect.poll(() => box.evaluate(element => getComputedStyle(element).backgroundColor))
        .not.toBe("rgb(250, 250, 250)")
    await expect.poll(() => box.evaluate(element => getComputedStyle(element).color))
        .toBe("rgb(250, 250, 250)")
})

test("derives secondary surface shades from the configurable secondary color", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    const root = page.locator("html")

    for (const mode of ["light", "dark"] as const) {
        await root.evaluate((element, value) => element.setAttribute("data-color-mode", value), mode)
        const shades = await root.evaluate((element) => {
            const styles = getComputedStyle(element)
            const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
            if (!context) throw new Error("Unable to create a canvas context for color normalization")
            const normalize = (value: string) => {
                context.fillStyle = value
                context.fillRect(0, 0, 1, 1)
                const [red, green, blue] = context.getImageData(0, 0, 1, 1).data
                return [red, green, blue]
            }
            return Array.from({ length: 5 }, (_, index) => [
                normalize(styles.getPropertyValue(`--light-${index + 1}`).trim()),
                normalize(styles.getPropertyValue(`--secondary-${index + 1}`).trim()),
            ])
        })

        for (const [index, [light, secondary]] of shades.entries()) {
            expect(Math.max(...light.map((channel, channelIndex) => Math.abs(channel - secondary[channelIndex]!))))
                .toBeLessThanOrEqual(2)
        }

        const original = await root.evaluate(element => getComputedStyle(element).getPropertyValue("--secondary-3"))
        await root.evaluate(element => element.style.setProperty("--secondary", "#123456"))
        const customized = await root.evaluate(element => getComputedStyle(element).getPropertyValue("--secondary-3"))
        expect(customized).not.toBe(original)
        await root.evaluate(element => element.style.removeProperty("--secondary"))
    }
})

test("groups appearance color controls into one rounded capsule", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    await page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "appearance", exact: true })
        .click()

    const controls = page.locator(".appearance-color-controls").first()
    const picker = controls.getByLabel("primary color picker")
    const hex = controls.getByLabel("primary hex value")

    await expect(controls).toHaveCSS("border-radius", "4px")
    await expect(controls).toHaveCSS("overflow", "hidden")
    await expect(picker).toHaveCSS("border-radius", "0px")
    await expect(hex).toHaveCSS("border-radius", "0px")

    await picker.hover()
    await expect(controls).toHaveCSS("border-color", "rgb(120, 195, 251)")
    await hex.focus()
    await expect(controls).toHaveCSS("border-color", "rgb(120, 195, 251)")
})

test("shows a primary and secondary hover difference in both color modes", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    await page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "appearance", exact: true })
        .click()

    const root = page.locator("html")
    const heading = page.locator(".settings-page > header h1")
    const primaryButton = page.locator(".settings-page button.primary").first()
    const secondaryButton = page.getByRole("button", { name: "Reset", exact: true })

    for (const mode of ["light", "dark"] as const) {
        await root.evaluate((element, value) => element.setAttribute("data-color-mode", value), mode)
        await heading.hover()

        const primaryBase = await primaryButton.evaluate(element => getComputedStyle(element).backgroundColor)
        await primaryButton.hover()
        await expect.poll(() => primaryButton.evaluate(element => getComputedStyle(element).backgroundColor))
            .not.toBe(primaryBase)

        await heading.hover()
        const secondaryBase = await secondaryButton.evaluate(element => getComputedStyle(element).backgroundColor)
        await secondaryButton.hover()
        await expect.poll(() => secondaryButton.evaluate(element => getComputedStyle(element).backgroundColor))
            .not.toBe(secondaryBase)
    }
})

test.describe("color mode preferences", () => {
    test("exposes the admin color mode defaults and user-switch permission", async ({ authenticatedPage: page }) => {
        await page.goto("/admin/settings")
        await page.getByRole("navigation", { name: "Settings sections" })
            .getByRole("button", { name: "appearance", exact: true })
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

    test("applies admin defaults and account color mode preferences", async ({ authenticatedPage: page }) => {
        let siteMode: "light" | "dark" = "dark"
        let allowModeSwitch = true
        let userMode: UserSettings["ui"]["colorMode"] = "default"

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
            await route.fulfill({ response, json: settings })
        })
        await page.route(url => new URL(url).pathname === "/api/profile/settings/update", async (route) => {
            const settings = await route.request().postDataJSON() as UserSettings
            userMode = settings.ui.colorMode
            await route.fulfill({ status: 200, json: settings })
        })

        await page.goto("/profile/preferences")
        const mode = page.locator('select[name="ui.colorMode"]')
        await expect(page.locator("html")).toHaveAttribute("data-color-mode", "dark")
        await expect(mode).toHaveValue("default")

        const darkAnchors = await page.locator("html").evaluate((root) => {
            const styles = getComputedStyle(root)
            return {
                lightBase: styles.getPropertyValue("--light-base").trim(),
                darkBase: styles.getPropertyValue("--dark-base").trim(),
                light: styles.getPropertyValue("--light").trim(),
                dark: styles.getPropertyValue("--dark").trim(),
                secondaryShade: styles.getPropertyValue("--secondary-2").trim(),
                colorScheme: styles.colorScheme,
            }
        })
        expect(darkAnchors.light).toBe(darkAnchors.darkBase)
        expect(darkAnchors.dark).toBe(darkAnchors.lightBase)
        expect(darkAnchors.colorScheme).toBe("dark")

        await mode.selectOption("light")
        await expect(page.locator("html")).toHaveAttribute("data-color-mode", "light")
        const lightSecondaryShade = await page.locator("html").evaluate(root =>
            getComputedStyle(root).getPropertyValue("--secondary-2").trim(),
        )
        expect(lightSecondaryShade).not.toBe(darkAnchors.secondaryShade)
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

test("uses defaults while logged out and reloads preferences after login", async ({ authenticatedSession, authenticatedPage: page }) => {
    const session = { user: authenticatedSession.user, token: authenticatedSession.accessToken }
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

    await expect(page.getByRole("button", { name: "Save", exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "Cancel", exact: true })).toBeVisible()
    const animationToggle = page.getByRole("checkbox", { name: "enable animations" })
    const animationSwitch = page.locator("label.toggle").filter({ has: animationToggle })
    await expect(animationToggle).toBeChecked()
    await expect(animationToggle).toBeEnabled()
    await animationToggle.focus()
    await expect(animationToggle).toBeFocused()
    await page.keyboard.press("Space")
    await expect(animationToggle).not.toBeChecked()
    await expect(animationSwitch).toHaveCSS("outline-style", "solid")
    await expect(animationSwitch).toHaveCSS("outline-width", "2px")
    await page.getByRole("button", { name: "Cancel" }).click()
    await expect(animationToggle).toBeChecked()

    await expect(page.getByRole("checkbox", { name: "in app notifications" })).toBeVisible()
    await expect(page.getByRole("checkbox", { name: "email notifications" })).toBeVisible()
    await expect(page.getByRole("spinbutton", { name: "hint duration" })).toBeVisible()
})
