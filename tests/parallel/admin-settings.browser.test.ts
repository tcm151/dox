import { expect, test } from "../utils/browser-fixtures"
import type { AppSettings, UserSettings } from "../../shared/types"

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
    await expect(checkout).toBeVisible()
    await expect(checkout).toBeChecked()

    await store.locator("..").click()
    await expect(checkout).toHaveCount(0)
    await page.getByRole("button", { name: "Save" }).click()
    await expect.poll(() => savedSettings?.payments.store.enabled).toBe(false)
    await expect.poll(() => savedSettings?.payments.checkout.enabled).toBe(false)

    await store.check()
    await expect(checkout).toBeVisible()
    await expect(checkout).not.toBeChecked()
    await checkout.check()
    await page.getByRole("button", { name: "Save" }).click()

    await expect.poll(() => savedSettings?.payments.checkout.enabled).toBe(true)
    await expect.poll(() => savedSettings?.payments.store.enabled).toBe(true)
})

test("shows the payment obligation explanation when settings cannot be saved", async ({ authenticatedPage: page }) => {
    const message = "Token use cannot be disabled while token balances or paid token credits remain outstanding."
    await page.route(url => new URL(url).pathname === "/api/admin/settings/default/update", async route => {
        await route.fulfill({
            status: 409,
            json: { statusCode: 409, statusMessage: message },
        })
    })

    await page.goto("/admin/settings")
    await page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "Payments", exact: true })
        .click()
    const tokenEconomy = page.getByRole("checkbox", { name: "enable token economy", exact: true })
    await tokenEconomy.locator("..").click()
    await expect(tokenEconomy).not.toBeChecked()
    await page.getByRole("button", { name: "Save" }).click()

    await expect(page.getByText(message, { exact: true })).toBeVisible()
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

    await navigation.getByRole("button", { name: "Publishing", exact: true }).click()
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

test("lists Admin settings in related sections", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    const navigation = page.getByRole("navigation", { name: "Settings sections" })

    await expect(navigation.getByRole("heading")).toHaveCount(0)
    await expect(navigation.getByRole("button")).toHaveText([
        "Feeds", "Publishing", "Appearance", "Moderation",
        "Admin", "Payments", "Information",
    ])
})

test("keeps publishing, feeds, and moderation controls in their sections", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    const navigation = page.getByRole("navigation", { name: "Settings sections" })

    await navigation.getByRole("button", { name: "Publishing", exact: true }).click()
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
    await settingsNav.getByRole("button", { name: "Appearance", exact: true }).click()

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
        .getByRole("button", { name: "Appearance", exact: true })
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
    const darkPageSurface = await root.evaluate(element => getComputedStyle(element).backgroundColor)
    await expect.poll(() => box.evaluate(element => getComputedStyle(element).backgroundColor))
        .not.toBe("rgb(250, 250, 250)")
    await expect.poll(() => box.evaluate(element => getComputedStyle(element).backgroundColor))
        .not.toBe(darkPageSurface)
    await expect.poll(() => box.evaluate(element => getComputedStyle(element).color))
        .toBe("rgb(250, 250, 250)")
})

test("keeps primary, accent, and neutral color palettes independent", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    const root = page.locator("html")
    const originalMode = await root.getAttribute("data-color-mode")
    const originalInlineColors = await root.evaluate(element => ({
        primary: element.style.getPropertyValue("--primary"),
        secondary: element.style.getPropertyValue("--secondary"),
        light: element.style.getPropertyValue("--light-base"),
        dark: element.style.getPropertyValue("--dark-base"),
    }))
    const readPalette = () => root.evaluate((element) => {
        const styles = getComputedStyle(element)
        return {
            lightShade: styles.getPropertyValue("--light-1").trim(),
            darkShade: styles.getPropertyValue("--dark-1").trim(),
            boxSurface: styles.getPropertyValue("--box-surface").trim(),
            primaryHover: styles.getPropertyValue("--primary-hover").trim(),
            secondaryShade: styles.getPropertyValue("--secondary-2").trim(),
            secondaryHover: styles.getPropertyValue("--secondary-hover").trim(),
        }
    })

    try {
        for (const mode of ["light", "dark"] as const) {
            await root.evaluate((element, value) => element.setAttribute("data-color-mode", value), mode)
            const initial = await readPalette()

            await root.evaluate((element) => {
                element.style.setProperty("--primary", "#123abc")
                element.style.setProperty("--secondary", "#654321")
            })
            const changedSemantic = await readPalette()
            expect(changedSemantic.lightShade).toBe(initial.lightShade)
            expect(changedSemantic.darkShade).toBe(initial.darkShade)
            expect(changedSemantic.boxSurface).toBe(initial.boxSurface)
            expect(changedSemantic.primaryHover).not.toBe(initial.primaryHover)
            expect(changedSemantic.secondaryShade).not.toBe(initial.secondaryShade)

            await root.evaluate((element) => {
                element.style.setProperty("--light-base", "#EEEEEE")
                element.style.setProperty("--dark-base", "#123456")
            })
            const changedNeutral = await readPalette()
            expect(changedNeutral.lightShade).not.toBe(changedSemantic.lightShade)
            expect(changedNeutral.darkShade).not.toBe(changedSemantic.darkShade)
            expect(changedNeutral.boxSurface).not.toBe(changedSemantic.boxSurface)
            expect(changedNeutral.primaryHover).toBe(changedSemantic.primaryHover)
            expect(changedNeutral.secondaryShade).toBe(changedSemantic.secondaryShade)
            expect(changedNeutral.secondaryHover).toBe(changedSemantic.secondaryHover)

            await root.evaluate((element, colors) => {
                element.style.setProperty("--primary", colors.primary)
                element.style.setProperty("--secondary", colors.secondary)
                element.style.setProperty("--light-base", colors.light)
                element.style.setProperty("--dark-base", colors.dark)
            }, originalInlineColors)
        }
    }
    finally {
        await root.evaluate((element, colors) => {
            element.style.setProperty("--primary", colors.primary)
            element.style.setProperty("--secondary", colors.secondary)
            element.style.setProperty("--light-base", colors.light)
            element.style.setProperty("--dark-base", colors.dark)
        }, originalInlineColors)
        if (originalMode === null) await root.evaluate(element => element.removeAttribute("data-color-mode"))
        else await root.evaluate((element, mode) => element.setAttribute("data-color-mode", mode), originalMode)
    }
})

test("groups appearance color controls into one rounded capsule", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    await page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "Appearance", exact: true })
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

test("exposes alternate semantic color controls", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    await page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "Appearance", exact: true })
        .click()

    for (const color of ["link", "info", "success", "warning", "danger"]) {
        await expect(page.getByLabel(`${color}-alt hex value`)).toBeVisible()
    }
})

test("swaps semantic text and surface colors between light and dark modes", async ({ authenticatedPage: page }) => {
    await page.goto("/feed/home")
    const root = page.locator("html")
    const originalMode = await root.getAttribute("data-color-mode")
    const readSemanticColors = () => root.evaluate((element) => {
        const colors: Record<string, { text: string, surface: string }> = {}
        for (const name of ["link", "info", "success", "warning", "danger"]) {
            const sample = document.createElement("div")
            sample.className = name
            sample.style.position = "fixed"
            sample.style.left = "-10000px"
            document.body.append(sample)
            const style = getComputedStyle(sample)
            colors[name] = { text: style.color, surface: style.backgroundColor }
            sample.remove()
        }
        return colors
    })

    let lightColors: Awaited<ReturnType<typeof readSemanticColors>>
    let darkColors: Awaited<ReturnType<typeof readSemanticColors>>
    try {
        await root.evaluate(element => element.setAttribute("data-color-mode", "light"))
        lightColors = await readSemanticColors()
        await root.evaluate(element => element.setAttribute("data-color-mode", "dark"))
        darkColors = await readSemanticColors()
    }
    finally {
        if (originalMode === null) await root.evaluate(element => element.removeAttribute("data-color-mode"))
        else await root.evaluate((element, mode) => element.setAttribute("data-color-mode", mode), originalMode)
    }

    for (const name of ["link", "info", "success", "warning", "danger"]) {
        expect(darkColors[name]?.text).toBe(lightColors[name]?.surface)
        expect(darkColors[name]?.surface).toBe(lightColors[name]?.text)
    }
})

test("shows a primary and secondary hover difference in both color modes", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    await page.getByRole("navigation", { name: "Settings sections" })
        .getByRole("button", { name: "Appearance", exact: true })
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

test("keeps hovered buttons distinct from their containing surface in both color modes", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    await page.evaluate(() => {
        const card = document.createElement("article")
        card.className = "box"
        card.id = "secondary-hover-regression-card"

        const button = document.createElement("button")
        button.className = "small"
        button.id = "secondary-hover-regression-button"
        button.textContent = "Profile"
        card.append(button)
        document.body.append(card)
    })

    const root = page.locator("html")
    const originalMode = await root.getAttribute("data-color-mode")
    const card = page.locator("#secondary-hover-regression-card")
    const button = page.locator("#secondary-hover-regression-button")
    try {
        for (const mode of ["light", "dark"] as const) {
            await root.evaluate((element, value) => element.setAttribute("data-color-mode", value), mode)
            const cardSurface = await card.evaluate(element => getComputedStyle(element).backgroundColor)
            const hoverTarget = await page.evaluate(() => {
                const sample = document.createElement("div")
                sample.style.backgroundColor = "var(--secondary)"
                document.body.append(sample)
                const color = getComputedStyle(sample).backgroundColor
                sample.remove()
                return color
            })

            await button.hover()
            await expect(button).toHaveCSS("background-color", hoverTarget)
            const contrastText = await page.locator("html").evaluate(root => {
                const sample = document.createElement("span")
                sample.style.color = "var(--secondary-contrast)"
                root.append(sample)
                const color = getComputedStyle(sample).color
                sample.remove()
                return color
            })
            await expect(button).toHaveCSS("color", contrastText)
            expect(await button.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(cardSurface)
        }
    }
    finally {
        if (originalMode === null) await root.evaluate(element => element.removeAttribute("data-color-mode"))
        else await root.evaluate((element, mode) => element.setAttribute("data-color-mode", mode), originalMode)
    }
})

test("secondary buttons and tags share the same colors in both modes", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    await page.evaluate(() => {
        const card = document.createElement("article")
        card.className = "box"
        card.id = "secondary-tag-regression-card"

        const button = document.createElement("button")
        button.className = "secondary"
        button.id = "secondary-button-regression"
        button.textContent = "Action"

        const tag = document.createElement("div")
        tag.className = "tag secondary inverted"
        tag.id = "secondary-tag-regression-tag"
        tag.textContent = "Visits"
        card.append(button, tag)
        document.body.append(card)
    })

    const root = page.locator("html")
    const originalMode = await root.getAttribute("data-color-mode")
    const card = page.locator("#secondary-tag-regression-card")
    const button = page.locator("#secondary-button-regression")
    const tag = page.locator("#secondary-tag-regression-tag")
    const resolveColor = (variable: string, property: "color" | "background-color") => page.evaluate((args) => {
        const sample = document.createElement("div")
        sample.style.setProperty(args.property, `var(${args.variable})`)
        document.body.append(sample)
        const color = getComputedStyle(sample).getPropertyValue(args.property)
        sample.remove()
        return color
    }, { variable, property })

    try {
        for (const mode of ["light", "dark"] as const) {
            await root.evaluate((element, value) => element.setAttribute("data-color-mode", value), mode)
            await page.mouse.move(0, 0)
            const secondaryText = mode === "dark" ? "--secondary-contrast" : "--secondary"
            await expect(button).toHaveCSS("background-color", await resolveColor("--light-2", "background-color"))
            await expect(button).toHaveCSS("color", await resolveColor(secondaryText, "color"))

            await button.hover()
            await expect(button).toHaveCSS("background-color", await resolveColor("--secondary", "background-color"))
            await expect(button).toHaveCSS("color", await resolveColor("--secondary-contrast", "color"))

            await page.mouse.move(0, 0)
            const cardSurface = await card.evaluate(element => getComputedStyle(element).backgroundColor)
            const tagSurface = await resolveColor("--light-2", "background-color")
            expect(tagSurface).not.toBe(cardSurface)
            await expect(tag).toHaveCSS("background-color", tagSurface)
            await expect(tag).toHaveCSS("color", await resolveColor(secondaryText, "color"))

            await tag.hover()
            await expect(tag).toHaveCSS("background-color", await resolveColor("--secondary", "background-color"))
            await expect(tag).toHaveCSS("color", await resolveColor("--secondary-contrast", "color"))
        }
    }
    finally {
        if (originalMode === null) await root.evaluate(element => element.removeAttribute("data-color-mode"))
        else await root.evaluate((element, mode) => element.setAttribute("data-color-mode", mode), originalMode)
    }
})

test("uses the base link color for dark-mode content links", async ({ authenticatedPage: page }) => {
    await page.goto("/feed/home")
    await page.evaluate(() => {
        const content = document.createElement("div")
        content.className = "content"
        content.id = "link-color-regression-content"

        const link = document.createElement("a")
        link.href = "#"
        link.textContent = "Color link"
        content.append(link)
        document.body.append(content)
    })

    const root = page.locator("html")
    const originalMode = await root.getAttribute("data-color-mode")
    try {
        await root.evaluate(element => element.setAttribute("data-color-mode", "dark"))
        const baseLinkColor = await page.evaluate(() => {
            const sample = document.createElement("span")
            sample.style.color = "var(--link)"
            document.body.append(sample)
            const color = getComputedStyle(sample).color
            sample.remove()
            return color
        })
        await expect(page.locator("#link-color-regression-content a")).toHaveCSS("color", baseLinkColor)
    }
    finally {
        if (originalMode === null) await root.evaluate(element => element.removeAttribute("data-color-mode"))
        else await root.evaluate((element, mode) => element.setAttribute("data-color-mode", mode), originalMode)
    }
})

test("uses the base link color for dark-mode focus indicators", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    await page.evaluate(() => {
        const fixture = document.createElement("div")
        const button = document.createElement("button")
        button.id = "focus-color-regression-button"
        button.textContent = "Focus probe"

        const field = document.createElement("div")
        field.className = "field"
        const input = document.createElement("input")
        input.id = "focus-color-regression-input"
        input.type = "text"
        field.append(input)
        fixture.append(button, field)
        document.body.prepend(fixture)
    })

    const root = page.locator("html")
    const originalMode = await root.getAttribute("data-color-mode")
    try {
        await root.evaluate(element => element.setAttribute("data-color-mode", "dark"))
        const baseLinkColor = await page.evaluate(() => {
            const sample = document.createElement("span")
            sample.style.color = "var(--link)"
            document.body.append(sample)
            const color = getComputedStyle(sample).color
            sample.remove()
            return color
        })

        const button = page.locator("#focus-color-regression-button")
        await page.keyboard.press("Tab")
        await expect(button).toBeFocused()
        await expect(button).toHaveCSS("outline-color", baseLinkColor)

        const input = page.locator("#focus-color-regression-input")
        await input.focus()
        await expect(input).toHaveCSS("border-color", baseLinkColor)
    }
    finally {
        if (originalMode === null) await root.evaluate(element => element.removeAttribute("data-color-mode"))
        else await root.evaluate((element, mode) => element.setAttribute("data-color-mode", mode), originalMode)
    }
})

test("keeps form tip text readable in dark mode", async ({ authenticatedPage: page }) => {
    await page.goto("/admin/settings")
    await page.evaluate(() => {
        const field = document.createElement("div")
        field.className = "field"

        const tip = document.createElement("span")
        tip.className = "tip"
        tip.id = "tip-color-regression"
        tip.textContent = "Helpful details"
        field.append(tip)
        document.body.append(field)
    })

    const root = page.locator("html")
    const originalMode = await root.getAttribute("data-color-mode")
    const tip = page.locator("#tip-color-regression")
    const resolveColor = (variable: string) => page.evaluate((name) => {
        const sample = document.createElement("div")
        sample.style.color = `var(${name})`
        document.body.append(sample)
        const color = getComputedStyle(sample).color
        sample.remove()
        return color
    }, variable)

    try {
        for (const mode of ["light", "dark"] as const) {
            await root.evaluate((element, value) => element.setAttribute("data-color-mode", value), mode)
            const expectedColor = await resolveColor(mode === "dark" ? "--dark-4" : "--light-4")
            await expect(tip).toHaveCSS("color", expectedColor)
        }
    }
    finally {
        if (originalMode === null) await root.evaluate(element => element.removeAttribute("data-color-mode"))
        else await root.evaluate((element, mode) => element.setAttribute("data-color-mode", mode), originalMode)
    }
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

