import type { AppSettings } from "../../shared/types"
import { extractId } from "../../shared/utils/records"
import { expect, seedBrowserSession, test as base } from "../utils/browser-fixtures"

const test = base.extend<{ tokenBalancesCleared: void }>({
    tokenBalancesCleared: [async ({ authenticatedSession, databaseQuery }, use) => {
        const balanceResponse = await databaseQuery(
            authenticatedSession.accessToken,
            "SELECT id, tokens FROM user WHERE id != user:deleted AND tokens > 0;",
        )
        if (!balanceResponse.ok()) throw new Error(await balanceResponse.text())
        const [balances] = await balanceResponse.json() as { id: string, tokens: number }[][]

        const clearResponse = await databaseQuery(
            authenticatedSession.accessToken,
            "UPDATE user SET tokens = 0 WHERE id != user:deleted;",
        )
        if (!clearResponse.ok()) throw new Error(await clearResponse.text())

        try {
            await use()
        }
        finally {
            if (balances?.length) {
                const restoreResponse = await databaseQuery(
                    authenticatedSession.accessToken,
                    balances.map(({ id, tokens }) => `UPDATE ${id} SET tokens = ${tokens};`).join("\n"),
                )
                if (!restoreResponse.ok()) throw new Error(await restoreResponse.text())
            }
        }
    }, { auto: true }],
})

async function getSettings(page: import("@playwright/test").Page, apiUrl: (path: string) => string, accessToken: string): Promise<AppSettings> {
    const response = await page.request.get(apiUrl("/api/settings/default"), {
        headers: { Authorization: accessToken },
    })
    if (!response.ok()) throw new Error(await response.text())
    return await response.json() as AppSettings
}

async function saveSettings(page: import("@playwright/test").Page, apiUrl: (path: string) => string, accessToken: string, settings: AppSettings): Promise<AppSettings> {
    const settingsId = extractId(settings.id)
    if (!settingsId) throw new Error("App settings record has no ID.")

    const response = await page.request.post(apiUrl(`/api/admin/settings/${settingsId}/update`), {
        headers: { Authorization: accessToken },
        data: settings,
    })
    if (!response.ok()) throw new Error(await response.text())
    return await response.json() as AppSettings
}

async function advanceTutorial(tutorial: import("@playwright/test").Locator, steps: number): Promise<void> {
    for (let index = 0; index < steps; index++) {
        await tutorial.getByRole("button", { name: "Next" }).click()
    }
}

test("opens only for administrators while admin setup is incomplete", async ({ page, apiUrl, authenticatedSession, exampleServer }) => {
    const original = await getSettings(page, apiUrl, authenticatedSession.accessToken)

    try {
        await saveSettings(page, apiUrl, authenticatedSession.accessToken, {
            ...original,
            admin: { ...original.admin, setup: false },
        })

        await page.goto("/feed")
        await expect(page.getByRole("dialog", { name: "Setup Community" })).toHaveCount(0)

        await seedBrowserSession(page, exampleServer.users.postAuthor)
        await page.goto("/feed")
        await expect(page.getByRole("dialog", { name: "Setup Community" })).toHaveCount(0)

        await seedBrowserSession(page, authenticatedSession)
        await page.goto("/feed")
        await expect(page.getByRole("dialog", { name: "Setup Community" })).toBeVisible()
    }
    finally {
        await saveSettings(page, apiUrl, authenticatedSession.accessToken, original)
    }
})

test("applies the Classic Forum profile and preserves payment options when unchanged", async ({ authenticatedPage: page, apiUrl, authenticatedSession }) => {
    const original = await getSettings(page, apiUrl, authenticatedSession.accessToken)
    const initial: AppSettings = {
        ...original,
        admin: {
            ...original.admin,
            setup: false,
            access: { ...original.admin.access, private: true },
            registration: { ...original.admin.registration, mode: "invite" },
        },
        appearance: {
            ...original.appearance,
            colors: { ...original.appearance.colors, primary: "#123456" },
        },
        voting: { ...original.voting, enabled: false, misleading: false },
        tokens: { enabled: false },
        payments: {
            ...original.payments,
            checkout: { enabled: false },
            store: { enabled: false },
            subscriptions: { enabled: false },
        },
        posts: { enabled: false },
        threads: { enabled: false },
        links: { enabled: true },
        polls: { enabled: true },
        media: {
            ...original.media,
            images: {
                ...original.media.images,
                enabled: false,
                attachments: { ...original.media.images.attachments, posts: false, threads: false },
            },
            gallery: { enabled: false },
            audio: { ...original.media.audio, enabled: true },
            tokens: { enabled: false },
            video: { ...original.media.video, enabled: true },
        },
        feeds: {
            ...original.feeds,
            discover: false,
            saved: true,
            topics: false,
            posts: false,
            threads: false,
            links: true,
            images: false,
            audio: true,
            video: true,
            polls: true,
        },
        publications: { ...original.publications, enabled: true },
    }
    await saveSettings(page, apiUrl, authenticatedSession.accessToken, initial)

    try {
        await page.goto("/feed")
        const tutorial = page.getByRole("dialog", { name: "Setup Community" })
        await expect(tutorial).toBeVisible()
        await tutorial.getByRole("radio", { name: /Classic Forum/ }).check()
        await tutorial.getByRole("button", { name: "Next" }).click()
        await expect(tutorial.getByText(/Access remains public with open registration/)).toBeVisible()
        await tutorial.getByRole("button", { name: "Next" }).click()
        await expect(tutorial.getByRole("checkbox", { name: "Enable Posts" })).toBeChecked()
        await expect(tutorial.getByRole("checkbox", { name: "Enable Threads" })).not.toBeChecked()
        await expect(tutorial.getByRole("checkbox", { name: "Enable Links" })).toBeChecked()
        await expect(tutorial.getByRole("checkbox", { name: "Enable voting" })).toBeChecked()
        await expect(tutorial.getByRole("checkbox", { name: "Enable misleading votes" })).toBeChecked()
        await tutorial.getByRole("list", { name: "Setup progress" }).getByText("4. Access").click()
        await expect(tutorial.locator("#setup-registration-mode")).toHaveValue("public")
        await expect(tutorial.getByRole("checkbox", { name: "Enable private access" })).not.toBeChecked()
        await advanceTutorial(tutorial, 2)
        await expect(tutorial.getByText("Registration mode: Invite -> Public")).toBeVisible()
        await expect(tutorial.getByText("Private access: On -> Off")).toBeVisible()
        await expect(tutorial.getByText("Home feed: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Personal custom feeds: On -> Off")).toBeVisible()
        await expect(tutorial.getByText("Voting: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Misleading votes: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Post image attachments: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Post publishing: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Gallery publishing: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Posts feed: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Gallery feed: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Recordings feed: On -> Off")).toBeVisible()
        await expect(tutorial.getByText("Video feed: On -> Off")).toBeVisible()
        await expect(tutorial.getByText("Poll feed: On -> Off")).toBeVisible()
        await expect(tutorial.getByText("Topics feed: Off -> On")).toBeVisible()

        await tutorial.getByRole("button", { name: "Apply and Finish" }).click()
        await expect(tutorial).toHaveCount(0)

        const saved = await getSettings(page, apiUrl, authenticatedSession.accessToken)
        expect(saved.admin.setup).toBe(true)
        expect(saved.posts.enabled).toBe(true)
        expect(saved.threads.enabled).toBe(false)
        expect(saved.links.enabled).toBe(true)
        expect(saved.polls.enabled).toBe(false)
        expect(saved.media.images.enabled).toBe(true)
        expect(saved.media.images.attachments.posts).toBe(true)
        expect(saved.media.images.attachments.threads).toBe(false)
        expect(saved.media.gallery.enabled).toBe(true)
        expect(saved.media.audio.enabled).toBe(false)
        expect(saved.media.video.enabled).toBe(false)
        expect(saved.feeds.posts).toBe(true)
        expect(saved.feeds.discover).toBe(true)
        expect(saved.feeds.saved).toBe(false)
        expect(saved.feeds.threads).toBe(false)
        expect(saved.feeds.links).toBe(true)
        expect(saved.feeds.topics).toBe(true)
        expect(saved.feeds.images).toBe(true)
        expect(saved.feeds.audio).toBe(false)
        expect(saved.feeds.video).toBe(false)
        expect(saved.feeds.polls).toBe(false)
        expect(saved.publications.enabled).toBe(false)
        expect(saved.admin.access.private).toBe(false)
        expect(saved.admin.registration.mode).toBe("public")
        expect(saved.appearance.colors.primary).toBe("#123456")
        expect(saved.voting.enabled).toBe(true)
        expect(saved.voting.misleading).toBe(true)
        expect(saved.payments).toEqual(initial.payments)
        expect(saved.tokens).toEqual(initial.tokens)
        expect(saved.media.tokens).toEqual(initial.media.tokens)
        expect(saved.email).toEqual(initial.email)
    }
    finally {
        await saveSettings(page, apiUrl, authenticatedSession.accessToken, original)
    }
})

test("applies the Discussion Threads profile with Topics and personal custom feeds", async ({ authenticatedPage: page, apiUrl, authenticatedSession }) => {
    const original = await getSettings(page, apiUrl, authenticatedSession.accessToken)
    const initial: AppSettings = {
        ...original,
        admin: {
            ...original.admin,
            setup: false,
            access: { ...original.admin.access, private: true },
            registration: { ...original.admin.registration, mode: "invite" },
        },
        voting: { ...original.voting, enabled: false, misleading: true },
        tokens: { enabled: false },
        payments: {
            ...original.payments,
            checkout: { enabled: false },
            store: { enabled: false },
            subscriptions: { enabled: false },
        },
        posts: { enabled: true },
        threads: { enabled: false },
        links: { enabled: true },
        polls: { enabled: true },
        media: {
            ...original.media,
            images: {
                ...original.media.images,
                attachments: { ...original.media.images.attachments, posts: false, threads: false },
            },
            gallery: { enabled: true },
            audio: { ...original.media.audio, enabled: true },
            tokens: { enabled: false },
            video: { ...original.media.video, enabled: true },
        },
        feeds: {
            ...original.feeds,
            discover: false,
            saved: false,
            topics: false,
            posts: true,
            threads: false,
            links: true,
            images: true,
            audio: true,
            video: true,
            polls: true,
        },
        publications: { ...original.publications, enabled: true },
    }
    await saveSettings(page, apiUrl, authenticatedSession.accessToken, initial)

    try {
        await page.goto("/feed")
        const tutorial = page.getByRole("dialog", { name: "Setup Community" })
        await expect(tutorial).toBeVisible()
        await tutorial.getByRole("radio", { name: /Discussion Threads/ }).check()
        await tutorial.getByRole("button", { name: "Next" }).click()
        await expect(tutorial.getByText("Threads are the primary publishing type, with image attachments enabled by default.")).toBeVisible()
        await expect(tutorial.getByText("Misleading votes are off, while other moderation settings remain unchanged.")).toBeVisible()
        await tutorial.getByRole("button", { name: "Next" }).click()
        await expect(tutorial.getByRole("checkbox", { name: "Enable Posts" })).not.toBeChecked()
        await expect(tutorial.getByRole("checkbox", { name: "Enable Threads" })).toBeChecked()
        await expect(tutorial.getByRole("checkbox", { name: "Enable Links" })).not.toBeChecked()
        await tutorial.getByRole("button", { name: "Next" }).click()
        await expect(tutorial.locator("#setup-registration-mode")).toHaveValue("public")
        await expect(tutorial.getByRole("checkbox", { name: "Enable private access" })).not.toBeChecked()
        await advanceTutorial(tutorial, 2)
        await expect(tutorial.getByText("Registration mode: Invite -> Public")).toBeVisible()
        await expect(tutorial.getByText("Private access: On -> Off")).toBeVisible()
        await expect(tutorial.getByText("Personal custom feeds: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Home feed: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Topics feed: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Voting: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Misleading votes: On -> Off")).toBeVisible()
        await expect(tutorial.getByText("Post image attachments: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Thread image attachments: Off -> On")).toBeVisible()
        await tutorial.getByRole("button", { name: "Apply and Finish" }).click()
        await expect(tutorial).toHaveCount(0)

        const saved = await getSettings(page, apiUrl, authenticatedSession.accessToken)
        expect(saved.posts.enabled).toBe(false)
        expect(saved.threads.enabled).toBe(true)
        expect(saved.links.enabled).toBe(false)
        expect(saved.polls.enabled).toBe(false)
        expect(saved.media.gallery.enabled).toBe(false)
        expect(saved.media.audio.enabled).toBe(false)
        expect(saved.media.video.enabled).toBe(false)
        expect(saved.feeds.discover).toBe(true)
        expect(saved.feeds.saved).toBe(true)
        expect(saved.feeds.topics).toBe(true)
        expect(saved.feeds.threads).toBe(true)
        expect(saved.feeds.images).toBe(false)
        expect(saved.publications.enabled).toBe(false)
        expect(saved.voting.enabled).toBe(true)
        expect(saved.voting.misleading).toBe(false)
        expect(saved.media.images.attachments.posts).toBe(true)
        expect(saved.media.images.attachments.threads).toBe(true)
        expect(saved.admin.access.private).toBe(false)
        expect(saved.admin.registration.mode).toBe("public")
        expect(saved.media.images.enabled).toBe(initial.media.images.enabled)
    }
    finally {
        await saveSettings(page, apiUrl, authenticatedSession.accessToken, original)
    }
})

test("requires confirmation before enabling private access", async ({ authenticatedPage: page, apiUrl, authenticatedSession }) => {
    const original = await getSettings(page, apiUrl, authenticatedSession.accessToken)
    const initial: AppSettings = {
        ...original,
        admin: {
            ...original.admin,
            setup: false,
            access: { ...original.admin.access, private: false },
            registration: { ...original.admin.registration, mode: "public" },
        },
    }
    await saveSettings(page, apiUrl, authenticatedSession.accessToken, initial)

    try {
        await page.goto("/feed")
        const tutorial = page.getByRole("dialog", { name: "Setup Community" })
        await expect(tutorial).toBeVisible()
        await advanceTutorial(tutorial, 3)
        await tutorial.getByRole("checkbox", { name: "Enable private access" }).check()
        await tutorial.getByLabel("Registration").selectOption("request")
        await advanceTutorial(tutorial, 2)
        await expect(tutorial.getByText("Registration mode: Public -> Request")).toBeVisible()
        await tutorial.getByRole("button", { name: "Apply and Finish" }).click()

        const confirmation = page.getByRole("dialog", { name: "Confirm private access" })
        await expect(confirmation).toContainText("Only signed-in users")
        await expect(confirmation).toContainText("search engines")
        await confirmation.getByRole("button", { name: "Yes" }).click()

        await expect(tutorial).toHaveCount(0)
        const saved = await getSettings(page, apiUrl, authenticatedSession.accessToken)
        expect(saved.admin.access.private).toBe(true)
        expect(saved.admin.registration.mode).toBe("request")
        expect(saved.admin.registration.inviteExpiry).toBe(initial.admin.registration.inviteExpiry)
        expect(saved.admin.setup).toBe(true)
    }
    finally {
        await saveSettings(page, apiUrl, authenticatedSession.accessToken, original)
    }
})

test("applies the Personal Blog profile without enabling payment features", async ({ authenticatedPage: page, apiUrl, authenticatedSession }) => {
    const original = await getSettings(page, apiUrl, authenticatedSession.accessToken)
    const initial: AppSettings = {
        ...original,
        admin: {
            ...original.admin,
            setup: false,
            access: { ...original.admin.access, private: true },
            registration: { ...original.admin.registration, mode: "invite" },
        },
        feeds: { ...original.feeds, discover: false, saved: false },
        voting: { ...original.voting, enabled: true, misleading: true },
        payments: {
            ...original.payments,
            checkout: { enabled: false },
            store: { enabled: false },
            subscriptions: { enabled: false },
        },
        tokens: { enabled: false },
        media: {
            ...original.media,
            images: {
                ...original.media.images,
                attachments: { ...original.media.images.attachments, posts: false },
            },
            audio: { ...original.media.audio, enabled: false },
            tokens: { enabled: false },
        },
    }
    await saveSettings(page, apiUrl, authenticatedSession.accessToken, initial)

    try {
        await page.goto("/feed")
        const tutorial = page.getByRole("dialog", { name: "Setup Community" })
        await expect(tutorial).toBeVisible()
        await tutorial.getByRole("radio", { name: /Personal Blog/ }).check()
        const nextStep = tutorial.locator(".admin-setup footer button.primary")
        await nextStep.click()
        await nextStep.click()
        await expect(tutorial.getByRole("checkbox", { name: "Enable voting" })).not.toBeChecked()
        await expect(tutorial.getByRole("checkbox", { name: "Enable misleading votes" })).toHaveCount(0)
        await nextStep.click()
        await expect(tutorial.locator("#setup-registration-mode")).toHaveValue("public")
        await expect(tutorial.getByRole("checkbox", { name: "Enable private access" })).not.toBeChecked()
        await nextStep.click()
        await expect(tutorial.getByRole("checkbox", { name: "Enable Store" })).not.toBeChecked()
        await expect(tutorial.getByRole("checkbox", { name: "Enable token economy" })).not.toBeChecked()
        await expect(tutorial.getByRole("checkbox", { name: "Enable membership offers" })).not.toBeChecked()
        await nextStep.click()
        await tutorial.locator(".admin-setup footer button.primary").click()

        await expect(tutorial).toHaveCount(0)
        const saved = await getSettings(page, apiUrl, authenticatedSession.accessToken)
        expect(saved.posts.enabled).toBe(true)
        expect(saved.threads.enabled).toBe(false)
        expect(saved.links.enabled).toBe(false)
        expect(saved.media.gallery.enabled).toBe(true)
        expect(saved.media.audio.enabled).toBe(true)
        expect(saved.publications.enabled).toBe(true)
        expect(saved.feeds.discover).toBe(true)
        expect(saved.feeds.saved).toBe(true)
        expect(saved.voting.enabled).toBe(false)
        expect(saved.voting.misleading).toBe(false)
        expect(saved.media.images.attachments.posts).toBe(true)
        expect(saved.payments).toEqual(initial.payments)
        expect(saved.tokens).toEqual(initial.tokens)
        expect(saved.media.tokens).toEqual(initial.media.tokens)
        expect(saved.admin.access.private).toBe(false)
        expect(saved.admin.registration.mode).toBe("public")
        expect(saved.admin.setup).toBe(true)
    }
    finally {
        await saveSettings(page, apiUrl, authenticatedSession.accessToken, original)
    }
})

test("defaults payment features off during incomplete setup", async ({ authenticatedPage: page, apiUrl, authenticatedSession }) => {
    const original = await getSettings(page, apiUrl, authenticatedSession.accessToken)
    const initial: AppSettings = {
        ...original,
        admin: { ...original.admin, setup: false },
        tokens: { enabled: true },
        media: {
            ...original.media,
            tokens: { enabled: true },
        },
        payments: {
            ...original.payments,
            checkout: { enabled: false },
            store: { enabled: true },
            subscriptions: { enabled: true },
        },
    }
    await saveSettings(page, apiUrl, authenticatedSession.accessToken, initial)

    try {
        await page.goto("/feed")
        const tutorial = page.getByRole("dialog", { name: "Setup Community" })
        await expect(tutorial).toBeVisible()
        await tutorial.getByRole("list", { name: "Setup progress" }).getByText("5. Payments").click()
        await expect(tutorial.getByRole("checkbox", { name: "Enable Store" })).not.toBeChecked()
        await expect(tutorial.getByRole("checkbox", { name: "Enable token economy" })).not.toBeChecked()
        await expect(tutorial.getByRole("checkbox", { name: "Enable membership offers" })).not.toBeChecked()
        await expect(tutorial.getByRole("checkbox", { name: "Charge tokens for media uploads" })).toHaveCount(0)

        await tutorial.getByRole("button", { name: "Next" }).click()
        await expect(tutorial.getByText("Store: On -> Off")).toBeVisible()
        await expect(tutorial.getByText("Token economy: On -> Off")).toBeVisible()
        await expect(tutorial.getByText("Charge tokens for media uploads: On -> Off")).toBeVisible()
        await expect(tutorial.getByText("Membership offers: On -> Off")).toBeVisible()
        await tutorial.getByRole("button", { name: "Apply and Finish" }).click()
        await expect(tutorial).toHaveCount(0)

        const saved = await getSettings(page, apiUrl, authenticatedSession.accessToken)
        expect(saved.payments.store.enabled).toBe(false)
        expect(saved.payments.checkout.enabled).toBe(false)
        expect(saved.payments.subscriptions.enabled).toBe(false)
        expect(saved.payments.products).toEqual(initial.payments.products)
        expect(saved.tokens.enabled).toBe(false)
        expect(saved.media.tokens.enabled).toBe(false)
    }
    finally {
        await saveSettings(page, apiUrl, authenticatedSession.accessToken, original)
    }
})

test("saves payment, token, and membership choices from the payments step", async ({ authenticatedPage: page, apiUrl, authenticatedSession }) => {
    const original = await getSettings(page, apiUrl, authenticatedSession.accessToken)
    const initial: AppSettings = {
        ...original,
        admin: { ...original.admin, setup: false },
        tokens: { enabled: false },
        payments: {
            ...original.payments,
            checkout: { enabled: false },
            store: { enabled: false },
            subscriptions: { enabled: false },
        },
        media: {
            ...original.media,
            tokens: { enabled: false },
        },
    }
    await saveSettings(page, apiUrl, authenticatedSession.accessToken, initial)

    try {
        await page.goto("/feed")
        const tutorial = page.getByRole("dialog", { name: "Setup Community" })
        await expect(tutorial).toBeVisible()
        await advanceTutorial(tutorial, 4)
        await tutorial.getByRole("checkbox", { name: "Enable token economy" }).check()
        await tutorial.getByRole("checkbox", { name: "Charge tokens for media uploads" }).check()
        await tutorial.getByRole("checkbox", { name: "Enable Store" }).check()
        await tutorial.getByRole("checkbox", { name: "Enable membership offers" }).check()
        await tutorial.getByRole("button", { name: "Next" }).click()
        await expect(tutorial.getByText("Token economy: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Charge tokens for media uploads: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Store: Off -> On")).toBeVisible()
        await expect(tutorial.getByText("Membership offers: Off -> On")).toBeVisible()
        await tutorial.getByRole("button", { name: "Apply and Finish" }).click()
        await expect(tutorial).toHaveCount(0)

        const saved = await getSettings(page, apiUrl, authenticatedSession.accessToken)
        expect(saved.tokens.enabled).toBe(true)
        expect(saved.media.tokens.enabled).toBe(true)
        expect(saved.payments.store.enabled).toBe(true)
        expect(saved.payments.subscriptions.enabled).toBe(true)
        expect(saved.payments.checkout).toEqual(initial.payments.checkout)
        expect(saved.payments.products).toEqual(initial.payments.products)
    }
    finally {
        await saveSettings(page, apiUrl, authenticatedSession.accessToken, original)
    }
})

test("persists skipping setup and allows administrators to reopen the tutorial", async ({ authenticatedPage: page, apiUrl, authenticatedSession }) => {
    const original = await getSettings(page, apiUrl, authenticatedSession.accessToken)
    await saveSettings(page, apiUrl, authenticatedSession.accessToken, {
        ...original,
        admin: { ...original.admin, setup: false },
    })

    try {
        await page.goto("/feed")
        const tutorial = page.getByRole("dialog", { name: "Setup Community" })
        await expect(tutorial).toBeVisible()
        let documentRequests = 0
        page.on("request", (request) => {
            if (request.resourceType() === "document") documentRequests++
        })
        await tutorial.getByRole("button", { name: "Close Setup Community" }).click()
        await expect(tutorial).toHaveCount(0)
        expect((await getSettings(page, apiUrl, authenticatedSession.accessToken)).admin.setup).toBe(true)

        await page.locator("nav").getByRole("link", { name: "Inbox", exact: true }).click()
        await expect(page).toHaveURL(/\/inbox$/)
        expect(documentRequests).toBe(0)

        await page.reload()
        await expect(page.getByRole("dialog", { name: "Setup Community" })).toHaveCount(0)

        await page.goto("/admin/settings")
        await page.getByRole("navigation", { name: "Settings sections" })
            .getByRole("button", { name: "Admin", exact: true })
            .click()
        await page.getByRole("button", { name: "Open", exact: true }).click()
        const reopened = page.getByRole("dialog", { name: "Setup Community" })
        await expect(reopened).toBeVisible()
        await reopened.getByRole("button", { name: "Close Setup Community" }).click()
        await expect(reopened).toHaveCount(0)
        expect((await getSettings(page, apiUrl, authenticatedSession.accessToken)).admin.setup).toBe(true)
    }
    finally {
        await saveSettings(page, apiUrl, authenticatedSession.accessToken, original)
    }
})
