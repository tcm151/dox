import { expect, it } from "vitest"
import { extractId } from "../../shared/utils/records"
import type { AppSettings, UserSettings } from "../../shared/types"
import { expectStatus, fetch, grabExampleServer, grabUser } from "../utils/test-server"

const admin = await grabUser("admin")
const otherUser = (await grabExampleServer("default")).users.commentAuthor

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
    })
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

it("persists an empty invite expiry as no expiry", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const updatedSettings: AppSettings = {
        ...originalSettings,
        admin: {
            ...originalSettings.admin,
            registration: {
                ...originalSettings.admin.registration,
                inviteExpiry: "",
            },
        },
    }

    try {
        expectStatus(await admin.fetchRaw(`/api/admin/settings/${extractId(originalSettings.id)}/update`, {
            method: "POST",
            body: updatedSettings,
        }), 200)

        const savedSettings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(savedSettings.admin.registration.inviteExpiry).toBe("")
    }
    finally {
        expectStatus(await admin.fetchRaw(`/api/admin/settings/${extractId(originalSettings.id)}/update`, {
            method: "POST",
            body: originalSettings,
        }), 200, "restore app settings")
    }
})

it("persists a seconds-based invite expiry", async () => {
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const updatedSettings: AppSettings = {
        ...originalSettings,
        admin: {
            ...originalSettings.admin,
            registration: {
                ...originalSettings.admin.registration,
                inviteExpiry: "30s",
            },
        },
    }

    try {
        expectStatus(await admin.fetchRaw(`/api/admin/settings/${extractId(originalSettings.id)}/update`, {
            method: "POST",
            body: updatedSettings,
        }), 200)

        const savedSettings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(savedSettings.admin.registration.inviteExpiry).toBe("30s")
    }
    finally {
        expectStatus(await admin.fetchRaw(`/api/admin/settings/${extractId(originalSettings.id)}/update`, {
            method: "POST",
            body: originalSettings,
        }), 200, "restore app settings")
    }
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
})

it("rejects invalid direct database writes to nested application settings", async () => {
    const invalidQueries = [
        "UPDATE appSettings:default SET feeds.unexpected = true;",
        "UPDATE appSettings:default SET feeds.hot.recency = 721;",
        "UPDATE appSettings:default SET admin.registration.mode = \"closed\";",
        "UPDATE appSettings:default SET admin.registration.inviteExpiry = \"not-a-duration\";",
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

it("rejects malformed notification preferences without changing saved settings", async () => {
    const originalSettings = await admin.fetch<UserSettings>("/api/profile/settings")
    const invalidSettings: UserSettings = {
        ...originalSettings,
        notifications: {
            ...originalSettings.notifications,
            inApp: "false" as unknown as boolean,
        },
    }

    const response = await admin.fetchRaw("/api/profile/settings/update", {
        method: "PUT",
        body: invalidSettings,
    })
    expectStatus(response, 400)

    const savedSettings = await admin.fetch<UserSettings>("/api/profile/settings")
    expect(savedSettings.notifications).toEqual(originalSettings.notifications)
    expect(savedSettings.ui).toEqual(originalSettings.ui)
})

it("rejects invalid feed and comment preferences without changing saved settings", async () => {
    const originalSettings = await admin.fetch<UserSettings>("/api/profile/settings")
    const invalidSettings: UserSettings[] = [
        {
            ...originalSettings,
            feed: { ...originalSettings.feed, type: "invalid" as UserSettings["feed"]["type"] },
        },
        {
            ...originalSettings,
            feed: { ...originalSettings.feed, sort: "invalid" as UserSettings["feed"]["sort"] },
        },
        {
            ...originalSettings,
            comments: { sort: "invalid" as UserSettings["comments"]["sort"] },
        },
    ]

    for (const settings of invalidSettings) {
        expectStatus(await admin.fetchRaw("/api/profile/settings/update", {
            method: "PUT",
            body: settings,
        }), 400)
    }

    expect(await admin.fetch<UserSettings>("/api/profile/settings")).toEqual(originalSettings)
})

it("persists account preferences only for the authenticated user", async () => {
    const originalAdminSettings = await admin.fetch<UserSettings>("/api/profile/settings")
    const originalOtherSettings = await otherUser.fetch<UserSettings>("/api/profile/settings")
    const updatedSettings: UserSettings = {
        ...originalAdminSettings,
        feed: { type: "mutuals", sort: "new" },
        comments: { sort: "top" },
        ui: {
            hoverAnimations: !originalAdminSettings.ui.hoverAnimations,
            hintDuration: originalAdminSettings.ui.hintDuration + 500,
        },
        content: {
            ...originalAdminSettings.content,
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
        expect(savedAdminSettings.content).toEqual(updatedSettings.content)
        expect(savedAdminSettings.notifications).toEqual(originalAdminSettings.notifications)

        const savedOtherSettings = await otherUser.fetch<UserSettings>("/api/profile/settings")
        expect(savedOtherSettings).toEqual(originalOtherSettings)
    }
    finally {
        const restoreResponse = await admin.fetchRaw("/api/profile/settings/update", {
            method: "PUT",
            body: originalAdminSettings,
        })
        expectStatus(restoreResponse, 200, "restore admin preferences")
    }
})