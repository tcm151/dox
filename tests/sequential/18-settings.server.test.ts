import { Duration } from "surrealdb"
import { describe, expect, it } from "vitest"
import { extractId } from "../../shared/utils/records"
import { referralReward, tokenBalanceLimit } from "../../shared/utils/tokens"
import type { AppSettings, User, UserSettings } from "../../shared/types"
import type { CreateSubscriptionCheckoutRequest, UpdateUserSettingsRequest } from "../../shared/types/requests"
import { CheckoutManager } from "../../server/utils/payments/CheckoutManager"
import { SubscriptionManager } from "../../server/utils/payments/SubscriptionManager"
import { ReferralManager } from "../../server/utils/repos/ReferralManager"
import { expectStatus, fetch, grabExampleServer, grabUser, createTemporaryAccount, uniqueTestIp } from "../utils/test-server"
import { installDatabaseQueryBridge } from "../utils/test-database-query"
import { toUserSettingsUpdate, uniqueTestId } from "../utils/test-data"
import { test as testWithSettings } from "../utils/vitest-fixtures"

const admin = await grabUser("admin")
const otherUser = (await grabExampleServer("default")).users.commentAuthor

testWithSettings("applies username change settings without blocking other profile edits", async ({ appSettings, temporaryAccounts }) => {
    const account = await temporaryAccounts.create("RenameRule", "Rename-rule-test-password")
    const renamed = `Renamed${uniqueTestId(12)}`
    const path = "/api/profile/update"
    const setRenamePolicy = (usernameChanges: boolean, changeCooldown = appSettings.original.admin.accounts.changeCooldown) => appSettings.update({
        ...appSettings.original,
        admin: {
            ...appSettings.original.admin,
            accounts: { ...appSettings.original.admin.accounts, usernameChanges, changeCooldown },
        },
    })

    expect(appSettings.original.admin.accounts.usernameChanges).toBe(true)
    expect(new Duration(appSettings.original.admin.accounts.changeCooldown).equals(Duration.days(30))).toBe(true)
    expectStatus(await setRenamePolicy(false, "0s"), 200)
    expectStatus(await account.fetchRaw(path, { method: "POST", body: { name: renamed, description: "Rejected edit" } }), 403)
    const unchanged = await account.fetch<User>("/api/profile/authenticate")
    expect(unchanged.name).toBe(account.user.name)
    expect(unchanged.description).toBe(account.user.description)
    expectStatus(await account.fetchRaw(path, { method: "POST", body: { name: account.user.name, description: "Allowed edit" } }), 200)
    expect(await account.fetch<User>("/api/profile/authenticate"))
        .toMatchObject({ name: account.user.name, description: "Allowed edit" })

    expectStatus(await setRenamePolicy(true), 200)
    expectStatus(await account.fetchRaw(path, { method: "POST", body: { name: renamed } }), 200)
    await admin.query(`
        UPDATE moderatorLog SET time = time::now() - 13h
        WHERE target = ${account.user.id} AND action = "username.change";
    `)
    expectStatus(await account.fetchRaw(path, { method: "POST", body: { name: account.user.name } }), 409, "prior rename is within the default cooldown")

    expectStatus(await setRenamePolicy(true, "1y"), 200)
    for (const invalid of ["-1s", "1.5h", "1y1ns"]) {
        expectStatus(await setRenamePolicy(true, invalid), 400)
    }
    const saved = await admin.fetch<AppSettings>("/api/settings/default")
    expect(new Duration(saved.admin.accounts.changeCooldown).equals(new Duration("1y"))).toBe(true)

    expectStatus(await setRenamePolicy(true, "12h"), 200)
    expectStatus(await account.fetchRaw(path, { method: "POST", body: { name: account.user.name } }), 200, "prior rename is outside the shortened cooldown")
    expectStatus(await account.fetchRaw(path, { method: "POST", body: { name: renamed } }), 409, "new rename is within the shortened cooldown")

    expectStatus(await setRenamePolicy(true, "0s"), 200)
    expectStatus(await account.fetchRaw(path, { method: "POST", body: { name: renamed } }), 200, "zero allows immediate renames")
    expect((await account.fetch<User>("/api/profile/authenticate")).name).toBe(renamed)
})

testWithSettings("applies a validated session duration to existing sessions and login cleanup", async ({ appSettings, temporaryAccounts }) => {
    const password = "Session-duration-test-password"
    const account = await temporaryAccounts.create("SessionLimit", password)
    const path = "/api/profile/authenticate"
    const setDuration = (sessionDuration: string) => appSettings.update({
        ...appSettings.original,
        admin: {
            ...appSettings.original.admin,
            accounts: { ...appSettings.original.admin.accounts, sessionDuration },
        },
    })

    expect(new Duration(appSettings.original.admin.accounts.sessionDuration).equals(Duration.days(7))).toBe(true)
    await admin.query(`UPDATE ${account.accessToken} SET time = time::now() - 36h + 1m;`)
    expectStatus(await account.fetchRaw(path), 200, "existing session before shortening the policy")
    expectStatus(await setDuration("1d12h"), 200)
    for (const invalid of ["invalid", "1.5d", "23h59m", "30d1ns"]) {
        expectStatus(await setDuration(invalid), 400)
    }
    expect((await admin.fetch<AppSettings>("/api/settings/default")).admin.accounts.sessionDuration).toBe("1d12h")
    expectStatus(await account.fetchRaw(path), 200, "existing session just within the new policy")
    await admin.query(`UPDATE ${account.accessToken} SET time = time::now() - 36h - 1m;`)
    expectStatus(await account.fetchRaw(path), 401, "existing session just beyond the new policy")

    const login = await fetch("/api/profile/login", {
        headers: { Authorization: btoa(`${account.user.name}:${password}`), "X-Forwarded-For": uniqueTestIp() },
    })
    expectStatus(login, 200, "sign in again after tightening the session policy")
    const match = login.headers.get("set-cookie")?.match(/Max-Age=(\d+)/i)
    const maxAge = Number(match?.[1])
    expect(maxAge).toBeGreaterThan(36 * 3600 - 60)
    expect(maxAge).toBeLessThanOrEqual(36 * 3600)
    const [remaining] = await admin.query<string[][]>(`SELECT VALUE id FROM ${account.accessToken};`)
    expect(remaining).toEqual([])
})

async function getMembershipCheckoutRequest(userId: string): Promise<CreateSubscriptionCheckoutRequest> {
    const [[product]] = await admin.query<{ id: string }[][]>(`
        SELECT id FROM product
        WHERE key = "membership-basic-monthly" AND version = 1
        LIMIT 1;
    `)
    if (!product) throw new Error("The seeded membership product was not found.")

    return {
        userId,
        currency: "cad",
        item: {
            name: "Basic",
            price: 500,
            quantity: 1,
            product: product.id,
            type: "membership",
            fulfillment: { tier: "basic" },
            status: "pending",
            subscription: { interval: "month" },
        },
    }
}

describe("application setting defaults", () => {
    it("defaults admin setup to incomplete and persists completion", async () => {
        const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
        const settingsPath = `/api/admin/settings/${extractId(originalSettings.id)}/update`
        const completeSetupPath = `/api/admin/settings/${extractId(originalSettings.id)}/setup/complete`

        try {
            const incomplete = {
                ...originalSettings,
                admin: { ...originalSettings.admin, setup: false },
            }
            expectStatus(await admin.fetchRaw(settingsPath, { method: "POST", body: incomplete }), 200)
            expect((await admin.fetch<AppSettings>("/api/settings/default")).admin.setup).toBe(false)

            expectStatus(await otherUser.fetchRaw(completeSetupPath, { method: "POST" }), 403)
            expect((await admin.fetch<AppSettings>("/api/settings/default")).admin.setup).toBe(false)

            const completed = await admin.fetchRaw(completeSetupPath, { method: "POST" })
            expectStatus(completed, 200)
            expect(completed._data).toEqual({ ...incomplete.admin, setup: true })
            expect(await admin.fetch<AppSettings>("/api/settings/default")).toEqual({
                ...incomplete,
                admin: { ...incomplete.admin, setup: true },
            })
        }
        finally {
            expectStatus(await admin.fetchRaw(settingsPath, { method: "POST", body: originalSettings }), 200)
        }
    })

    it("defaults content visibility modes to masking", async () => {
        const settings = await fetch("/api/settings/default").then(response => response.json()) as AppSettings
        expect(settings.content.visibility).toEqual({
            nsfw: "mask",
            spoiler: "mask",
        })
    })

    it("defaults gallery publishing and image attachments to enabled", async () => {
        const settings = await fetch("/api/settings/default").then(response => response.json()) as AppSettings
        expect(settings.media.gallery.enabled).toBe(true)
        expect(settings.media.images.attachments).toEqual({
            posts: true,
            threads: true,
            threadLimit: 3,
        })
    })

    it("defaults publishing and feeds to the Classic Forum profile", async () => {
        const settings = await admin.fetch<AppSettings>("/api/settings/default")

        expect(settings.posts.enabled).toBe(true)
        expect(settings.links.enabled).toBe(true)
        expect(settings.threads.enabled).toBe(false)
        expect(settings.media.audio.enabled).toBe(false)
        expect(settings.media.video.enabled).toBe(false)
        expect(settings.polls.enabled).toBe(false)
        expect(settings.feeds.posts).toBe(true)
        expect(settings.feeds.links).toBe(true)
        expect(settings.feeds.threads).toBe(false)
        expect(settings.feeds.discover).toBe(true)
        expect(settings.feeds.saved).toBe(false)
        expect(settings.feeds.images).toBe(true)
        expect(settings.feeds.audio).toBe(false)
        expect(settings.feeds.video).toBe(false)
        expect(settings.feeds.polls).toBe(false)
        expect(settings.feeds.topics).toBe(true)
    })

    it("defaults publication workflows to disabled", async () => {
        const settings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(settings.publications.enabled).toBe(false)
        expect(settings.publications.contributors).toBe(false)
        expect(settings.publications.home).toBe(false)
        expect(settings.publications.feed).toBe(false)
        expect(settings.publications.threads.enabled).toBe(false)
    })

    it("defaults token use and all payment capabilities off", async () => {
        const settings = await admin.fetch<AppSettings>("/api/settings/default")

        expect(settings.tokens.enabled).toBe(false)
        expect(settings.media.tokens.enabled).toBe(false)
        expect(settings.payments).toEqual({
            checkout: { enabled: false },
            store: { enabled: false },
            products: { enabled: false },
            subscriptions: { enabled: false },
        })
    })

    it("keeps the installation payment provider private and prevents changing it", async () => {
        const settings = await admin.fetch<AppSettings>("/api/settings/default")
        const [provider] = await admin.query<string[]>(`
            SELECT VALUE payments.provider
            FROM ONLY appSettings:default;
        `)

        expect(settings.payments).not.toHaveProperty("provider")
        expect(provider).toBe("stripe")

        const forgedSettings = {
            ...settings,
            payments: { ...settings.payments, provider: "alternate" },
        }
        const response = await admin.fetchRaw(
            `/api/admin/settings/${extractId(settings.id)}/update`,
            { method: "POST", body: forgedSettings },
        )
        expectStatus(response, 400)
    })

    it("defaults appearance colors and neutral bases", async () => {
        const settings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(settings.appearance.mode).toBe("light")
        expect(settings.appearance.allowModeSwitch).toBe(true)
        expect(settings.appearance.colors).toEqual({
            primary: "#2D2E42",
            secondary: "#6A6C77",
            link: "#78C3FB",
            linkAlt: "#D0EAFE",
            info: "#8783D1",
            infoAlt: "#DBDAF1",
            success: "#1FAD83",
            successAlt: "#BEF3E4",
            warning: "#FFBF1A",
            warningAlt: "#FFECBA",
            danger: "#F55D3E",
            dangerAlt: "#FDD7CF",
            light: "#FAFAFA",
            dark: "#2D2E42",
        })
    })
})

it("validates and persists publication settings", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const updateSettings = (settings: object) => admin.fetchRaw(
        `/api/admin/settings/${extractId(originalSettings.id)}/update`,
        { method: "POST", body: settings },
    )

    try {
        const publications = { ...originalSettings.publications, enabled: true, contributors: true, home: true }
        const enabledSettings = { ...originalSettings, publications }
        expectStatus(await updateSettings(enabledSettings), 200)
        expect((await admin.fetch<AppSettings>("/api/settings/default")).publications).toEqual(publications)

        for (const field of ["enabled", "contributors", "home", "feed"] as const) {
            const invalidSettings = { ...enabledSettings, publications: { ...publications, [field]: "false" } }
            expectStatus(await updateSettings(invalidSettings), 400)
        }
        expectStatus(await updateSettings({ ...enabledSettings, publications: { ...publications, home: false, feed: false } }), 400)
        expect((await admin.fetch<AppSettings>("/api/settings/default")).publications).toEqual(publications)
    }
    finally {
        expectStatus(await updateSettings(originalSettings), 200, "restore publication setting")
    }
})

it("validates and persists alternate semantic appearance colors", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const updateSettings = (settings: AppSettings) => admin.fetchRaw(
        `/api/admin/settings/${extractId(settings.id)}/update`,
        { method: "POST", body: settings },
    )
    const alternateColors = ["linkAlt", "infoAlt", "successAlt", "warningAlt", "dangerAlt"] as const

    try {
        for (const color of alternateColors) {
            const invalidSettings = structuredClone(originalSettings)
            invalidSettings.appearance.colors[color] = "not-a-hex-color"
            expectStatus(await updateSettings(invalidSettings), 400, `reject invalid ${color}`)
        }
        expect(await admin.fetch<AppSettings>("/api/settings/default")).toEqual(originalSettings)

        const updatedSettings = structuredClone(originalSettings)
        updatedSettings.appearance.colors.linkAlt = "#123456"
        expectStatus(await updateSettings(updatedSettings), 200, "save a custom link alternate color")
        expect((await admin.fetch<AppSettings>("/api/settings/default")).appearance.colors.linkAlt).toBe("#123456")
    }
    finally {
        expectStatus(await updateSettings(originalSettings), 200, "restore original appearance colors")
    }
})

it("validates and persists token and payment capability settings", async () => {
    const previousSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const originalSettings: AppSettings = {
        ...previousSettings,
        tokens: { ...previousSettings.tokens, enabled: true },
    }
    const updateSettings = (settings: AppSettings) => admin.fetchRaw(
        `/api/admin/settings/${extractId(settings.id)}/update`,
        { method: "POST", body: settings },
    )
    const invalidSettings: AppSettings[] = [
        {
            ...originalSettings,
            tokens: { enabled: "false" as unknown as boolean },
        },
        {
            ...originalSettings,
            payments: {
                ...originalSettings.payments,
                store: { enabled: "true" as unknown as boolean },
            },
        },
    ]
    const legacyMembershipAliasSettings = {
        ...originalSettings,
        payments: {
            ...originalSettings.payments,
            memberships: { enabled: false },
        },
    }
    try {
        expectStatus(await updateSettings(originalSettings), 200, "enable token use for capability checks")
        for (const settings of invalidSettings) {
            expectStatus(await updateSettings(settings), 400)
        }
        expectStatus(await updateSettings(legacyMembershipAliasSettings), 400)
        expect(await admin.fetch<AppSettings>("/api/settings/default")).toEqual(originalSettings)

        const [wallets] = await admin.query<string[][]>(`
            SELECT VALUE id FROM user
            WHERE id != user:deleted AND tokens > 0
            LIMIT 1;
        `)
        expect(wallets).toHaveLength(1)

        const storeDisabledSettings: AppSettings = {
            ...originalSettings,
            payments: {
                ...originalSettings.payments,
                checkout: { enabled: true },
                store: { enabled: false },
            },
        }
        expectStatus(await updateSettings(storeDisabledSettings), 200, "Store can be disabled while balances exist")
        expect((await admin.fetch<AppSettings>("/api/settings/default")).payments.checkout.enabled).toBe(false)
        expectStatus(await updateSettings(originalSettings), 200, "restore Store settings")

        const productSalesDisabledSettings: AppSettings = {
            ...originalSettings,
            payments: {
                ...originalSettings.payments,
                store: { enabled: true },
                products: { enabled: false },
            },
        }
        expectStatus(await updateSettings(productSalesDisabledSettings), 200, "product sales can be disabled while balances exist")
        expectStatus(await updateSettings(originalSettings), 200, "restore product settings")

        const updatedSettings: AppSettings = {
            ...originalSettings,
            tokens: { enabled: false },
            payments: {
                checkout: { enabled: true },
                store: { enabled: true },
                products: { enabled: true },
                subscriptions: { enabled: true },
            },
        }
        expectStatus(await updateSettings(updatedSettings), 200, "allow disabling token use with existing balances")

        const savedSettings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(savedSettings.tokens).toEqual(updatedSettings.tokens)
        expect(savedSettings.payments).toEqual(updatedSettings.payments)
        const [provider] = await admin.query<string[]>(`
            SELECT VALUE payments.provider
            FROM ONLY appSettings:default;
        `)
        expect(provider).toBe("stripe")

        const storeDisabledAfterTokenSettings: AppSettings = {
            ...updatedSettings,
            payments: {
                ...updatedSettings.payments,
                checkout: { enabled: true },
                store: { enabled: false },
            },
        }
        expectStatus(await updateSettings(storeDisabledAfterTokenSettings), 200)

        const savedStoreDisabledSettings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(savedStoreDisabledSettings.payments.store.enabled).toBe(false)
        expect(savedStoreDisabledSettings.payments.checkout.enabled).toBe(false)
    }
    finally {
        expectStatus(await updateSettings(previousSettings), 200, "restore app settings")
    }
})

it("blocks disabling token use only while token checkouts or paid credits are outstanding", async () => {
    const previousSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const enabledSettings: AppSettings = {
        ...previousSettings,
        tokens: { ...previousSettings.tokens, enabled: true },
    }
    const settingsPath = `/api/admin/settings/${extractId(previousSettings.id)}/update`
    const updateSettings = (settings: AppSettings) => admin.fetchRaw(settingsPath, { method: "POST", body: settings })
    const marker = uniqueTestId(12)
    const checkoutId = `checkout:tokenGuard${marker}`
    const account = await createTemporaryAccount("TokenGuard", `Test${marker}!`)

    try {
        expectStatus(await updateSettings(enabledSettings), 200, "enable token use for paid-credit guard")
        const disabledSettings = { ...enabledSettings, tokens: { enabled: false } }
        expect(account.user.tokens).toBe(256)
        expectStatus(await updateSettings(disabledSettings), 200, "starter balances do not block disabling token use")
        expect((await account.fetch<User>("/api/profile/authenticate")).tokens).toBe(account.user.tokens)
        expectStatus(await updateSettings(enabledSettings), 200, "re-enable token use for checkout scenarios")

        const [[product]] = await admin.query<{ id: string }[][]>(`
            SELECT id FROM product
            WHERE key = "token-package-1" AND version = 1
            LIMIT 1;
        `)
        if (!product) throw new Error("The seeded token package was not found.")

        // A scheduled retry must not fulfill the pending credit before the guard sees it.
        await admin.query(`
            UPDATE ${account.user.id} SET tokens = ${tokenBalanceLimit};
            CREATE ONLY ${checkoutId} SET
                user = ${account.user.id},
                provider = {},
                mode = "payment",
                items = [{
                    name: "1,024 tokens",
                    price: 500,
                    quantity: 1,
                    product: ${product.id},
                    type: "tokens",
                    fulfillment: { tokens: 1024 },
                    status: "pending"
                }],
                status = "creating",
                currency = "cad";
        `)

        const blockedSettings: AppSettings = {
            ...disabledSettings,
            about: { ...enabledSettings.about, summary: "Rejected settings must not be partially saved." },
        }
        for (const status of ["creating", "open", "complete"]) {
            await admin.query(`UPDATE ${checkoutId} SET status = "${status}";`)
            const rejected = await updateSettings(blockedSettings)
            expectStatus(rejected, 409, `${status} token checkout has an outstanding obligation`)
            expect(rejected._data).toMatchObject({
                statusMessage: "Resolve outstanding token checkouts and pending paid token credits before disabling token use.",
            })
            expect(await admin.fetch<AppSettings>("/api/settings/default")).toEqual(enabledSettings)
        }

        for (const [status, itemStatus] of [
            ["expired", "pending"],
            ["failed", "pending"],
            ["complete", "fulfilled"],
            ["complete", "canceled"],
        ]) {
            await admin.query(`UPDATE ${checkoutId} SET status = "${status}", items[0].status = "${itemStatus}";`)
            expectStatus(await updateSettings(disabledSettings), 200, `allow disabling with a ${status} checkout and ${itemStatus} item`)
            expectStatus(await updateSettings(enabledSettings), 200, "re-enable token use before the next checkout state")
        }
    }
    finally {
        try {
            await admin.query(`DELETE paymentHistory WHERE target = ${checkoutId}; DELETE ${checkoutId};`)
        }
        finally {
            try {
                expectStatus(await updateSettings(previousSettings), 200, "restore app settings")
            }
            finally {
                await account.cleanup()
            }
        }
    }
})

it("blocks disabling subscriptions until membership reservations and memberships are resolved", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const settingsPath = `/api/admin/settings/${extractId(originalSettings.id)}/update`
    const updateSettings = (settings: AppSettings) => admin.fetchRaw(settingsPath, { method: "POST", body: settings })
    const marker = uniqueTestId(12)
    const account = await createTemporaryAccount("SubGuard", `Test${marker}!`)
    let checkoutId: string | undefined

    try {
        installDatabaseQueryBridge(admin)
        const enabledSettings: AppSettings = {
            ...originalSettings,
            tokens: { enabled: true },
            payments: {
                ...originalSettings.payments,
                checkout: { enabled: true },
                store: { enabled: true },
                subscriptions: { enabled: true },
            },
        }
        expectStatus(await updateSettings(enabledSettings), 200)

        const checkoutRequest = await getMembershipCheckoutRequest(account.user.id)
        const checkout = await new CheckoutManager().createSubscriptionCheckout(checkoutRequest)
        checkoutId = checkout.id

        const blockedSettings: AppSettings = {
            ...enabledSettings,
            about: { ...enabledSettings.about, summary: "Rejected settings must not be partially saved." },
            payments: {
                ...enabledSettings.payments,
                subscriptions: { enabled: false },
            },
        }
        expectStatus(await updateSettings(blockedSettings), 409, "membership checkout reservation blocks disabling")
        expect(await admin.fetch<AppSettings>("/api/settings/default")).toEqual(enabledSettings)

        await admin.query(`UPDATE ${checkoutId} SET status = "complete";`)
        expectStatus(await updateSettings(blockedSettings), 409, "unlinked completed checkout blocks disabling")

        const subscriptionId = await new SubscriptionManager().createSubscriptionForCheckout(checkoutId)
        for (const status of ["pending", "active", "overdue"] as const) {
            await admin.query(`UPDATE ${subscriptionId} SET status = "${status}";`)
            expectStatus(await updateSettings(blockedSettings), 409, `${status} membership blocks disabling`)
            expectStatus(await updateSettings({ ...enabledSettings, tokens: { enabled: false } }), 200, `${status} membership does not block disabling token use`)
            expectStatus(await updateSettings(enabledSettings), 200, `${status} membership does not block re-enabling token use`)
        }

        await admin.query(`UPDATE ${subscriptionId} SET status = "canceled";`)
        expectStatus(await updateSettings(blockedSettings), 200, "terminal membership permits disabling")
    }
    finally {
        if (checkoutId) {
            await admin.query(`
                DELETE paymentHistory WHERE target = ${checkoutId};
                DELETE paymentHistory WHERE target IN (
                    SELECT VALUE id FROM subscription WHERE checkout = ${checkoutId}
                );
                DELETE subscription WHERE checkout = ${checkoutId};
                DELETE ${checkoutId};
            `)
        }
        try {
            expectStatus(await updateSettings(originalSettings), 200, "restore app settings")
        }
        finally {
            await account.cleanup()
        }
    }
})

it("rejects membership checkout creation after subscriptions are disabled", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const settingsPath = `/api/admin/settings/${extractId(originalSettings.id)}/update`
    const updateSettings = (settings: AppSettings) => admin.fetchRaw(settingsPath, { method: "POST", body: settings })
    const marker = uniqueTestId(12)
    const account = await createTemporaryAccount("SubRace", `Test${marker}!`)

    try {
        installDatabaseQueryBridge(admin)
        const enabledSettings: AppSettings = {
            ...originalSettings,
            payments: {
                ...originalSettings.payments,
                checkout: { enabled: true },
                store: { enabled: true },
                subscriptions: { enabled: true },
            },
        }
        expectStatus(await updateSettings(enabledSettings), 200)

        const checkoutRequest = await getMembershipCheckoutRequest(account.user.id)
        const disabledSettings: AppSettings = {
            ...enabledSettings,
            payments: {
                ...enabledSettings.payments,
                subscriptions: { enabled: false },
            },
        }
        expectStatus(await updateSettings(disabledSettings), 200)
        await expect(new CheckoutManager().createSubscriptionCheckout(checkoutRequest))
            .rejects.toMatchObject({ statusCode: 403 })

        const [checkouts] = await admin.query<string[][]>(`
            SELECT VALUE id FROM checkout
            WHERE user = ${account.user.id} AND reservation = "membership";
        `)
        expect(checkouts).toEqual([])
    }
    finally {
        try {
            expectStatus(await updateSettings(originalSettings), 200, "restore app settings")
        }
        finally {
            await account.cleanup()
        }
    }
})

it("handles concurrent referral rewards and token-use settings updates", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const settingsPath = `/api/admin/settings/${extractId(originalSettings.id)}/update`
    const updateSettings = (settings: AppSettings) => admin.fetchRaw(settingsPath, { method: "POST", body: settings })
    const marker = uniqueTestId(12)
    const claimant = await createTemporaryAccount("RefClaim", `Test${marker}!`)
    const recipient = await createTemporaryAccount("RefTarget", `Test${marker}!`)

    try {
        installDatabaseQueryBridge(admin)
        const enabledSettings = { ...originalSettings, tokens: { enabled: true } }
        expectStatus(await updateSettings(enabledSettings), 200)

        const referralCode = extractId(recipient.user.id)
        if (!referralCode) throw new Error("The referral recipient has no record ID.")
        const disabledSettings = { ...enabledSettings, tokens: { enabled: false } }
        const [claimResult, settingsResponse] = await Promise.all([
            ReferralManager.claimReferral(claimant.user, referralCode),
            updateSettings(disabledSettings),
        ])

        expectStatus(settingsResponse, 200, "a concurrent referral reward does not block disabling token use")
        expect((await admin.fetch<AppSettings>("/api/settings/default")).tokens.enabled).toBe(false)
        expect(["claimed", "disabled"]).toContain(claimResult)
        const expectedBalance = recipient.user.tokens + (claimResult === "claimed" ? referralReward : 0)
        expect((await recipient.fetch<User>("/api/profile/authenticate")).tokens).toBe(expectedBalance)

        const claims = await admin.query<Array<Array<string>>>(`
            SELECT VALUE id FROM referralClaim WHERE claimant = ${claimant.user.id};
        `)
        expect(claims.flat()).toHaveLength(claimResult === "claimed" ? 1 : 0)
    }
    finally {
        await admin.query(`
            DELETE notification
            WHERE recipient = ${recipient.user.id} AND context = ${claimant.user.id};
            DELETE referralClaim
            WHERE claimant = ${claimant.user.id} OR recipient = ${recipient.user.id};
        `)
        try {
            expectStatus(await updateSettings(originalSettings), 200, "restore app settings")
        }
        finally {
            await claimant.cleanup()
            await recipient.cleanup()
        }
    }
})

it("disables referral rewards without blocking registration when token use is off", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const settingsPath = `/api/admin/settings/${extractId(originalSettings.id)}/update`
    const marker = uniqueTestId(12)
    const username = `NoReward${marker}`
    let registeredUserId: string | undefined

    try {
        expectStatus(await admin.fetchRaw(settingsPath, {
            method: "POST",
            body: { ...originalSettings, tokens: { enabled: false } },
        }), 200)

        const referrerTokens = (await otherUser.fetch<User>("/api/profile/authenticate")).tokens
        expectStatus(await admin.fetchRaw("/api/profile/referral", {
            method: "POST",
            body: { referral: extractId(otherUser.user.id) },
        }), 403)
        expect((await otherUser.fetch<User>("/api/profile/authenticate")).tokens).toBe(referrerTokens)

        const registration = await fetch("/api/user/register", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Forwarded-For": uniqueTestIp() },
            body: JSON.stringify({
                username,
                email: `${username.toLowerCase()}@example.invalid`,
                password: `Test${marker}!`,
                referral: "ignored-while-token-use-is-disabled",
            }),
        })
        expectStatus(registration, 200)
        const accessToken = await registration.text()
        const profile = await fetch("/api/profile/authenticate", {
            headers: { Authorization: accessToken },
        })
        expectStatus(profile, 200)
        registeredUserId = (await profile.json() as User).id

        const claims = await admin.query<Array<Array<string>>>(`
            SELECT VALUE id FROM referralClaim WHERE claimant = ${registeredUserId};
        `)
        expect(claims.flat()).toHaveLength(0)
    }
    finally {
        if (registeredUserId) {
            await admin.query(`
                DELETE notification WHERE context = ${registeredUserId};
                DELETE referralClaim WHERE claimant = ${registeredUserId} OR recipient = ${registeredUserId};
                DELETE session WHERE account IN (
                    SELECT VALUE id FROM account WHERE user = ${registeredUserId}
                );
                DELETE account WHERE user = ${registeredUserId};
                DELETE userSettings WHERE user = ${registeredUserId};
                DELETE user WHERE id = ${registeredUserId};
            `)
        }
        expectStatus(await admin.fetchRaw(settingsPath, { method: "POST", body: originalSettings }), 200, "restore app settings")
    }
})

it("persists admin-selected color mode settings", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const updatedSettings: AppSettings = {
        ...originalSettings,
        appearance: {
            ...originalSettings.appearance,
            mode: "dark",
            allowModeSwitch: false,
        },
    }
    const updateSettings = (settings: AppSettings) => admin.fetchRaw(
        `/api/admin/settings/${extractId(settings.id)}/update`,
        { method: "POST", body: settings },
    )

    try {
        expectStatus(await updateSettings(updatedSettings), 200)
        const savedSettings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(savedSettings.appearance.mode).toBe("dark")
        expect(savedSettings.appearance.allowModeSwitch).toBe(false)
    }
    finally {
        expectStatus(await updateSettings(originalSettings), 200, "restore app settings")
    }
})

it("rejects invalid application color mode settings", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const updateSettings = (settings: AppSettings) => admin.fetchRaw(
        `/api/admin/settings/${extractId(settings.id)}/update`,
        { method: "POST", body: settings },
    )
    const invalidSettings: AppSettings[] = [
        {
            ...originalSettings,
            appearance: { ...originalSettings.appearance, mode: "system" as AppSettings["appearance"]["mode"] },
        },
        {
            ...originalSettings,
            appearance: { ...originalSettings.appearance, allowModeSwitch: "false" as unknown as boolean },
        },
    ]

    for (const settings of invalidSettings) {
        expectStatus(await updateSettings(settings), 400)
    }
    expect(await admin.fetch<AppSettings>("/api/settings/default")).toEqual(originalSettings)
})

it("restricts application settings updates to administrators", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const response = await otherUser.fetchRaw(
        `/api/admin/settings/${extractId(originalSettings.id)}/update`,
        { method: "POST", body: originalSettings },
    )
    expectStatus(response, 403)
    expect(await admin.fetch<AppSettings>("/api/settings/default")).toEqual(originalSettings)
})

it("persists admin-configured appearance colors and neutral bases", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const updatedSettings: AppSettings = {
        ...originalSettings,
        appearance: {
            ...originalSettings.appearance,
            colors: {
                primary: "#123456",
                secondary: "#234567",
                link: "#345678",
                linkAlt: "#A1B2C3",
                info: "#456789",
                infoAlt: "#B2C3D4",
                success: "#56789A",
                successAlt: "#C3D4E5",
                warning: "#6789AB",
                warningAlt: "#D4E5F6",
                danger: "#789ABC",
                dangerAlt: "#E5F6A7",
                light: "#89ABCD",
                dark: "#9ABCDE",
            },
        },
    }
    const updateSettings = (settings: AppSettings) => admin.fetchRaw(
        `/api/admin/settings/${extractId(settings.id)}/update`,
        { method: "POST", body: settings },
    )

    try {
        expectStatus(await updateSettings(updatedSettings), 200)
        const savedSettings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(savedSettings.appearance.colors).toEqual(updatedSettings.appearance.colors)
    }
    finally {
        expectStatus(await updateSettings(originalSettings), 200, "restore app settings")
    }
})

it("persists and restores the About summary setting", async () => {
    const settingsResponse = await fetch("/api/settings/default")
    expectStatus(settingsResponse, 200)
    const originalSettings = await settingsResponse.json() as AppSettings
    expect(originalSettings.about.summary).toBe("")
    const updatedSettings: AppSettings = {
        ...originalSettings,
        about: { summary: "## About summary test\n\nThis content was saved by the integration test." },
    }
    const updateSettings = (settings: AppSettings) => admin.fetchRaw(
        `/api/admin/settings/${extractId(settings.id)}/update`,
        {
            method: "POST",
            body: settings,
        },
    )

    try {
        expectStatus((await updateSettings(updatedSettings)), 200)

        const updatedResponse = await fetch("/api/settings/default")
        expectStatus(updatedResponse, 200)
        const savedSettings = await updatedResponse.json() as AppSettings
        expect(savedSettings.about.summary).toBe(updatedSettings.about.summary)
    }
    finally {
        expectStatus((await updateSettings(originalSettings)), 200)
    }
})

it("persists slow-mode interval presets", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const updateSettings = (settings: AppSettings) => admin.fetchRaw(
        `/api/admin/settings/${extractId(settings.id)}/update`,
        { method: "POST", body: settings },
    )
    const updatedSettings: AppSettings = {
        ...originalSettings,
        moderation: {
            ...originalSettings.moderation,
            slowModes: [30, 60, 300, 900],
        },
    }

    try {
        expectStatus(await updateSettings(updatedSettings), 200)
        const savedSettings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(savedSettings.moderation.slowModes).toEqual(updatedSettings.moderation.slowModes)
    }
    finally {
        expectStatus(await updateSettings(originalSettings), 200, "restore app settings")
    }
})

it("defaults and persists topic Hot recency", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    expect(originalSettings.feeds.hot.recency).toBe(24)
    const updateSettings = (settings: AppSettings) => admin.fetchRaw(
        `/api/admin/settings/${extractId(settings.id)}/update`,
        { method: "POST", body: settings },
    )
    const updatedSettings: AppSettings = {
        ...originalSettings,
        feeds: {
            ...originalSettings.feeds,
            hot: { recency: 6 },
        },
    }

    try {
        expectStatus(await updateSettings(updatedSettings), 200)
        const savedSettings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(savedSettings.feeds.hot.recency).toBe(6)
    }
    finally {
        expectStatus(await updateSettings(originalSettings), 200, "restore app settings")
    }
})

it("validates, saves, and clears the content Hot window independently of Topics recency", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const settingsPath = `/api/admin/settings/${extractId(originalSettings.id)}/update`
    const updateWindow = (window?: number | string | null) => admin.fetchRaw(settingsPath, {
        method: "POST",
        body: {
            ...originalSettings,
            feeds: { ...originalSettings.feeds, hot: { ...originalSettings.feeds.hot, window } },
        },
    })
    const readHotSettings = async () => (await admin.fetch<AppSettings>("/api/settings/default")).feeds.hot

    try {
        expect(originalSettings.feeds.hot.window).toBeUndefined()
        for (const window of [1, 720]) {
            expectStatus(await updateWindow(window), 200, `save ${window} hours`)
            expect(await readHotSettings()).toEqual({ recency: originalSettings.feeds.hot.recency, window })
        }

        for (const invalidWindow of [0, 721, 1.5, "24", null]) {
            expectStatus(await updateWindow(invalidWindow), 400, `reject ${JSON.stringify(invalidWindow)}`)
        }
        expect((await readHotSettings()).window).toBe(720)

        expectStatus(await updateWindow(), 200, "clear the window")
        expect(await readHotSettings()).toEqual(originalSettings.feeds.hot)
    }
    finally {
        expectStatus(await admin.fetchRaw(settingsPath, { method: "POST", body: originalSettings }), 200, "restore app settings")
    }
})

describe.each([
    { name: "empty", inviteExpiry: "" },
    { name: "seconds-based", inviteExpiry: "30s" },
])("invite expiry: $name", ({ inviteExpiry }) => {
    it("persists the configured value", async () => {
        const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
        const updatedSettings: AppSettings = {
            ...originalSettings,
            admin: {
                ...originalSettings.admin,
                registration: {
                    ...originalSettings.admin.registration,
                    inviteExpiry,
                },
            },
        }

        try {
            expectStatus(await admin.fetchRaw(`/api/admin/settings/${extractId(originalSettings.id)}/update`, {
                method: "POST",
                body: updatedSettings,
            }), 200)

            const savedSettings = await admin.fetch<AppSettings>("/api/settings/default")
            expect(savedSettings.admin.registration.inviteExpiry).toBe(inviteExpiry)
        }
        finally {
            expectStatus(await admin.fetchRaw(`/api/admin/settings/${extractId(originalSettings.id)}/update`, {
                method: "POST",
                body: originalSettings,
            }), 200, "restore app settings")
        }
    })
})

it("rejects invalid application settings without changing saved settings", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const invalidSettings: AppSettings[] = [
        {
            ...originalSettings,
            admin: {
                ...originalSettings.admin,
                registration: {
                    ...originalSettings.admin.registration,
                    mode: "closed" as AppSettings["admin"]["registration"]["mode"],
                },
            },
        },
        {
            ...originalSettings,
            admin: {
                ...originalSettings.admin,
                registration: {
                    ...originalSettings.admin.registration,
                    inviteExpiry: "not-a-duration",
                },
            },
        },
        {
            ...originalSettings,
            voting: {
                ...originalSettings.voting,
                enabled: "false" as unknown as boolean,
            },
        },
        {
            ...originalSettings,
            moderation: {
                ...originalSettings.moderation,
                threshold: 0,
            },
        },
        {
            ...originalSettings,
            appearance: {
                ...originalSettings.appearance,
                colors: {
                    ...originalSettings.appearance.colors,
                    light: "white",
                },
            },
        },
        {
            ...originalSettings,
            topics: {
                ...originalSettings.topics,
                perSubmission: 0,
            },
        },
        {
            ...originalSettings,
            feeds: {
                ...originalSettings.feeds,
                hot: { recency: 721 },
            },
        },
        {
            ...originalSettings,
            media: {
                ...originalSettings.media,
                gallery: {
                    ...originalSettings.media.gallery,
                    enabled: "false" as unknown as boolean,
                },
            },
        },
        {
            ...originalSettings,
            media: {
                ...originalSettings.media,
                images: {
                    ...originalSettings.media.images,
                    uploadLimit: 101,
                },
            },
        },
        {
            ...originalSettings,
            media: {
                ...originalSettings.media,
                images: {
                    ...originalSettings.media.images,
                    attachments: {
                        ...originalSettings.media.images.attachments,
                        posts: "false" as unknown as boolean,
                    },
                },
            },
        },
        ...[0, 11, 1.5].map(threadLimit => ({
            ...originalSettings,
            media: {
                ...originalSettings.media,
                images: {
                    ...originalSettings.media.images,
                    attachments: { ...originalSettings.media.images.attachments, threadLimit },
                },
            },
        })),
        {
            ...originalSettings,
            moderation: {
                ...originalSettings.moderation,
                slowModes: [30, 0],
            },
        },
        {
            ...originalSettings,
            email: {
                ...originalSettings.email,
                spool: { ...originalSettings.email.spool, dailyLimit: 0 },
            },
        },
        {
            ...originalSettings,
            email: {
                ...originalSettings.email,
                spool: { ...originalSettings.email.spool, batchLimit: 1001 },
            },
        },
        {
            ...originalSettings,
            email: {
                ...originalSettings.email,
                spool: { ...originalSettings.email.spool, maxRetries: 11 },
            },
        },
    ]

    for (const settings of invalidSettings) {
        const response = await admin.fetchRaw(
            `/api/admin/settings/${extractId(settings.id)}/update`,
            { method: "POST", body: settings },
        )
        expectStatus(response, 400)
        if (settings.moderation.slowModes[1] === 0) {
            const error = response._data as { message?: string }
            expect(error.message).toContain("moderation.slowModes[1]")
        }
        if (settings.email.spool.dailyLimit === 0) {
            const error = response._data as { message?: string }
            expect(error.message).toContain("email.spool.dailyLimit")
        }
    }

    const savedSettings = await admin.fetch<AppSettings>("/api/settings/default")
    expect(savedSettings).toEqual(originalSettings)
})

it("rejects unknown nested application setting keys", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const invalidSettings = {
        ...originalSettings,
        feeds: { ...originalSettings.feeds, unexpected: true },
    }
    const response = await admin.fetchRaw(
        `/api/admin/settings/${extractId(originalSettings.id)}/update`,
        { method: "POST", body: invalidSettings },
    )

    expectStatus(response, 400)
    const error = response._data as { message?: string }
    expect(error.message).toContain("feeds.unexpected")

    const invalidAdminSettings = {
        ...originalSettings,
        admin: { ...originalSettings.admin, unexpected: true },
    }
    const adminResponse = await admin.fetchRaw(
        `/api/admin/settings/${extractId(originalSettings.id)}/update`,
        { method: "POST", body: invalidAdminSettings },
    )
    expectStatus(adminResponse, 400)
    expect((adminResponse._data as { message?: string }).message).toContain("admin.unexpected")

    const invalidAppearanceSettings = {
        ...originalSettings,
        appearance: {
            ...originalSettings.appearance,
            colors: { ...originalSettings.appearance.colors, unexpected: true },
        },
    }
    const appearanceResponse = await admin.fetchRaw(
        `/api/admin/settings/${extractId(originalSettings.id)}/update`,
        { method: "POST", body: invalidAppearanceSettings },
    )
    expectStatus(appearanceResponse, 400)
    expect((appearanceResponse._data as { message?: string }).message).toContain("appearance.colors.unexpected")
})

it("rejects invalid direct database writes to nested application settings", async () => {
    const invalidQueries = [
        "UPDATE appSettings:default SET feeds.unexpected = true;",
        "UPDATE appSettings:default SET feeds.hot.recency = 721;",
        "UPDATE appSettings:default SET admin.registration.mode = \"closed\";",
        "UPDATE appSettings:default SET admin.registration.inviteExpiry = \"not-a-duration\";",
        "UPDATE appSettings:default SET appearance.colors.primary = \"not-a-color\";",
        "UPDATE appSettings:default SET appearance.colors.dark = \"not-a-color\";",
        "UPDATE appSettings:default SET email.spool.dailyLimit = 100001;",
        "UPDATE appSettings:default SET media.gallery.enabled = \"yes\";",
        "UPDATE appSettings:default SET media.images.gallery.enabled = true;",
        "UPDATE appSettings:default SET misc.feedback.enabled = \"yes\";",
    ]

    for (const query of invalidQueries) {
        const response = await admin.fetchRaw("/api/developer/database/query", {
            method: "POST",
            body: { query },
        })
        expect(response.status).toBeGreaterThanOrEqual(400)
    }
})

it("rejects a non-object application settings payload", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const response = await admin.fetchRaw(
        `/api/admin/settings/${extractId(originalSettings.id)}/update`,
        { method: "POST", body: null },
    )

    expectStatus(response, 400)
})

describe("account preference validation", () => {
    it("rejects malformed notification preferences without changing saved settings", async () => {
        const originalSettings = await admin.fetch<UserSettings>("/api/profile/settings")
        const invalidSettings = {
            ...toUserSettingsUpdate(originalSettings),
            notifications: {
                ...originalSettings.notifications,
                inApp: "false",
            },
        }

        const response = await admin.fetchRaw("/api/profile/settings/update", {
            method: "PUT",
            body: invalidSettings,
        })
        expectStatus(response, 400)
        expect(response._data).toMatchObject({ message: "notifications.inApp: must be a boolean" })

        const savedSettings = await admin.fetch<UserSettings>("/api/profile/settings")
        expect(savedSettings.notifications).toEqual(originalSettings.notifications)
        expect(savedSettings.ui).toEqual(originalSettings.ui)
    })

    it("rejects invalid feed and comment preferences without changing saved settings", async () => {
        const originalSettings = await admin.fetch<UserSettings>("/api/profile/settings")
        const preferences = toUserSettingsUpdate(originalSettings)
        const invalidSettings: [string, UpdateUserSettingsRequest][] = [
            ["feed.type", {
                ...preferences,
                feed: { ...originalSettings.feed, type: "invalid" as UserSettings["feed"]["type"] },
            }],
            ["feed.sort", {
                ...preferences,
                feed: { ...originalSettings.feed, sort: "invalid" as UserSettings["feed"]["sort"] },
            }],
            ["comments.sort", {
                ...preferences,
                comments: { sort: "invalid" as UserSettings["comments"]["sort"] },
            }],
            ["ui.colorMode", {
                ...preferences,
                ui: { ...originalSettings.ui, colorMode: "system" as UserSettings["ui"]["colorMode"] },
            }],
        ]

        for (const [field, settings] of invalidSettings) {
            const response = await admin.fetchRaw("/api/profile/settings/update", {
                method: "PUT",
                body: settings,
            })
            expectStatus(response, 400, field)
            expect(response._data).toMatchObject({ message: expect.stringContaining(`${field}: must be one of:`) })
        }

        expect(await admin.fetch<UserSettings>("/api/profile/settings")).toEqual(originalSettings)
    })

    it("rejects stored fields and invalid visibility preferences without changing saved settings", async () => {
        const originalSettings = await admin.fetch<UserSettings>("/api/profile/settings")
        const response = await admin.fetchRaw("/api/profile/settings/update", {
            method: "PUT",
            body: {
                ...toUserSettingsUpdate(originalSettings),
                id: originalSettings.id,
                notifications: {
                    ...originalSettings.notifications,
                    inApp: !originalSettings.notifications.inApp,
                },
                content: {
                    filters: originalSettings.content.filters,
                    visibility: { other: "show", nsfw: null },
                },
            },
        })

        expectStatus(response, 400)
        expect(response._data).toMatchObject({
            message: [
                "id: is not an allowed field",
                "content.filters: is not an allowed field",
                "content.visibility.other: is not an allowed field",
                "content.visibility.nsfw: must be one of: show, mask, filter",
            ].join(". "),
        })
        expect(await admin.fetch<UserSettings>("/api/profile/settings")).toEqual(originalSettings)
    })
})

it("persists account preferences only for the authenticated user", async () => {
    const originalAdminSettings = await admin.fetch<UserSettings>("/api/profile/settings")
    const originalOtherSettings = await otherUser.fetch<UserSettings>("/api/profile/settings")
    const updatedSettings: UpdateUserSettingsRequest = {
        ...toUserSettingsUpdate(originalAdminSettings),
        feed: { type: "mutuals", sort: "new" },
        comments: { sort: "top" },
        ui: {
            hoverAnimations: !originalAdminSettings.ui.hoverAnimations,
            hintDuration: originalAdminSettings.ui.hintDuration + 500,
            colorMode: "dark",
        },
        content: {
            visibility: {
                ...originalAdminSettings.content.visibility,
                nsfw: "filter",
            },
        },
    }

    try {
        const updateResponse = await admin.fetchRaw("/api/profile/settings/update", {
            method: "PUT",
            body: updatedSettings,
        })
        expectStatus(updateResponse, 200)

        const savedAdminSettings = await admin.fetch<UserSettings>("/api/profile/settings")
        expect(savedAdminSettings.feed).toEqual(updatedSettings.feed)
        expect(savedAdminSettings.comments).toEqual(updatedSettings.comments)
        expect(savedAdminSettings.ui).toEqual(updatedSettings.ui)
        expect(savedAdminSettings.content.visibility).toEqual(updatedSettings.content.visibility)
        expect(savedAdminSettings.content.filters).toEqual(originalAdminSettings.content.filters)
        expect(savedAdminSettings.notifications).toEqual(originalAdminSettings.notifications)

        const savedOtherSettings = await otherUser.fetch<UserSettings>("/api/profile/settings")
        expect(savedOtherSettings).toEqual(originalOtherSettings)
    }
    finally {
        const restoreResponse = await admin.fetchRaw("/api/profile/settings/update", {
            method: "PUT",
            body: toUserSettingsUpdate(originalAdminSettings),
        })
        expectStatus(restoreResponse, 200, "restore admin preferences")
    }
})
