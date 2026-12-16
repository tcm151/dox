import { expect, it } from "vitest"
import type { AppSettings } from "../../shared/types"
import { expectStatus, grabUser } from "../utils/test-server"

const admin = await grabUser("admin")

it("enables shared content capabilities for parallel tests", async () => {
    const original = await admin.fetch<AppSettings>("/api/settings/default")
    const enabledSettings: AppSettings = {
        ...original,
        voting: { ...original.voting, enabled: true, misleading: true, negative: true },
        feeds: {
            ...original.feeds,
            search: true,
            discover: true,
            saved: true,
            topics: true,
            posts: true,
            links: true,
            threads: true,
            images: true,
            audio: true,
            video: true,
            polls: true,
        },
        posts: { ...original.posts, enabled: true },
        links: { ...original.links, enabled: true },
        threads: { ...original.threads, enabled: true },
        media: {
            ...original.media,
            images: {
                ...original.media.images,
                enabled: true,
                attachments: {
                    ...original.media.images.attachments,
                    posts: true,
                    threads: true,
                },
            },
            gallery: { ...original.media.gallery, enabled: true },
            audio: { ...original.media.audio, enabled: true },
            video: { ...original.media.video, enabled: true },
        },
        polls: { ...original.polls, enabled: true },
        tokens: { ...original.tokens, enabled: true },
    }

    expectStatus(await admin.fetchRaw("/api/admin/settings/default/update", {
        method: "POST",
        body: enabledSettings,
    }), 200, "apply the parallel test settings profile")

    const saved = await admin.fetch<AppSettings>("/api/settings/default")
    expect(saved.posts.enabled).toBe(true)
    expect(saved.threads.enabled).toBe(true)
    expect(saved.feeds.saved).toBe(true)
    expect(saved.media.audio.enabled).toBe(true)
    expect(saved.polls.enabled).toBe(true)
    expect(saved.tokens.enabled).toBe(true)
})
