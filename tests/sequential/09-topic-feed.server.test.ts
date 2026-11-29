import { expect, it } from "vitest"
import type { AppSettings, FeedPage, Topic } from "../../shared/types"
import { expectStatus, fetch, grabUser } from "../utils/test-server"
import { extractId } from "../../shared/utils/records"

const admin = await grabUser("admin")

it("sorts and paginates the Topics feed by latest activity", async () => {
    const suffix = Date.now().toString()
    const topics = {
        multiType: `topicFeedMultiType${suffix}`,
        recent: `topicFeedRecent${suffix}`,
        oldFirst: `topicFeedOldFirst${suffix}`,
        newerFirst: `topicFeedZNewerFirst${suffix}`,
        oldActivity: `topicFeedOldActivity${suffix}`,
        unused: `topicFeedUnused${suffix}`,
    }
    const content = {
        multiPost: `topicFeedMultiPost${suffix}`,
        multiThread: `topicFeedMultiThread${suffix}`,
        multiGallery: `topicFeedMultiGallery${suffix}`,
        multiLink: `topicFeedMultiLink${suffix}`,
        recentPost: `topicFeedRecentPost${suffix}`,
        oldFirstPost: `topicFeedOldFirstPost${suffix}`,
        oldFirstLink: `topicFeedOldFirstLink${suffix}`,
        newerFirstPost: `topicFeedNewerFirstPost${suffix}`,
        newerFirstLink: `topicFeedNewerFirstLink${suffix}`,
        oldActivityPost: `topicFeedOldActivityPost${suffix}`,
    }
    const topicIds = Object.values(topics).map(id => `topic:${id}`)

    async function readAll(sortBy: "new" | "hot" | "top") {
        const ids: string[] = []
        let offset = 0

        while (true) {
            const response = await fetch(`/api/feed/topics?sortBy=${sortBy}&pageSize=3&offset=${offset}`)
            expectStatus(response, 200)
            const page = await response.json() as FeedPage<Topic>
            expect(page.pageSize).toBe(3)
            expect(page.offset).toBe(offset)
            expect(page.items.length).toBeLessThanOrEqual(3)
            ids.push(...page.items.map(topic => topic.id))
            expect(new Set(ids).size).toBe(ids.length)
            if (!page.more) return ids
            offset += page.pageSize
        }
    }

    try {
        await admin.query(`
            LET $now = time::now();
            CREATE ONLY topic:${topics.multiType} SET visits = 1, votes.positive = [${admin.user.id}];
            CREATE ONLY topic:${topics.recent} SET visits = 1, votes.positive = [${admin.user.id}];
            CREATE ONLY topic:${topics.oldFirst} SET visits = 1, votes.positive = [${admin.user.id}];
            CREATE ONLY topic:${topics.newerFirst} SET visits = 1, votes.positive = [${admin.user.id}];
            CREATE ONLY topic:${topics.oldActivity} SET visits = 1, votes.positive = [${admin.user.id}];
            CREATE ONLY topic:${topics.unused} SET visits = 100000, votes.positive = [${admin.user.id}];
            CREATE ONLY post:${content.multiPost} SET
                user = ${admin.user.id}, title = "Topic activity post", content = "",
                topics = [topic:${topics.multiType}], time = $now - 4d;
            CREATE ONLY thread:${content.multiThread} SET
                user = ${admin.user.id}, content = "Topic activity thread",
                topics = [topic:${topics.multiType}], time = $now - 3d;
            CREATE ONLY gallery:${content.multiGallery} SET
                user = ${admin.user.id}, title = "Topic activity gallery",
                topics = [topic:${topics.multiType}], time = $now - 2d;
            CREATE ONLY link:${content.multiLink} SET
                user = ${admin.user.id}, title = "Topic activity link", url = "https://example.invalid",
                topics = [topic:${topics.multiType}], time = $now - 1h;
            CREATE ONLY post:${content.recentPost} SET
                user = ${admin.user.id}, title = "Topic recent activity", content = "",
                topics = [topic:${topics.recent}], time = $now - 2h;
            CREATE ONLY post:${content.oldFirstPost} SET
                user = ${admin.user.id}, title = "Topic old first activity", content = "",
                topics = [topic:${topics.oldFirst}], time = $now - 20d;
            CREATE ONLY link:${content.oldFirstLink} SET
                user = ${admin.user.id}, title = "Topic newer old activity", url = "https://example.invalid",
                topics = [topic:${topics.oldFirst}], time = $now - 3h;
            CREATE ONLY post:${content.newerFirstPost} SET
                user = ${admin.user.id}, title = "Topic newer first use", content = "",
                topics = [topic:${topics.newerFirst}], time = $now - 5d;
            CREATE ONLY link:${content.newerFirstLink} SET
                user = ${admin.user.id}, title = "Topic newer latest activity", url = "https://example.invalid",
                topics = [topic:${topics.newerFirst}], time = $now - 3h;
            CREATE ONLY post:${content.oldActivityPost} SET
                user = ${admin.user.id}, title = "Topic old activity", content = "",
                topics = [topic:${topics.oldActivity}], time = $now - 25h;
        `)

        const defaultResponse = await fetch("/api/feed/topics?pageSize=3")
        expectStatus(defaultResponse, 200)
        const defaultPage = await defaultResponse.json() as FeedPage<Topic>
        const hotResponse = await fetch("/api/feed/topics?sortBy=hot&pageSize=3")
        expectStatus(hotResponse, 200)
        const hotPage = await hotResponse.json() as FeedPage<Topic>
        expect(defaultPage.items.map(topic => topic.id)).toEqual(hotPage.items.map(topic => topic.id))

        const newOrder = await readAll("new")
        const hotOrder = await readAll("hot")
        const topOrder = await readAll("top")
        const fixtureOrder = (order: string[]) => order.filter(id => topicIds.includes(id))
        const expectedActivityOrder = [
            `topic:${topics.multiType}`,
            `topic:${topics.recent}`,
            `topic:${topics.newerFirst}`,
            `topic:${topics.oldFirst}`,
            `topic:${topics.oldActivity}`,
            `topic:${topics.unused}`,
        ]

        expect(fixtureOrder(newOrder)).toEqual(expectedActivityOrder)
        expect(fixtureOrder(hotOrder)).toEqual(expectedActivityOrder)
        expect(fixtureOrder(topOrder)[0]).toBe(`topic:${topics.unused}`)
        expect(fixtureOrder(topOrder).indexOf(`topic:${topics.multiType}`))
            .toBeLessThan(fixtureOrder(topOrder).indexOf(`topic:${topics.recent}`))
    }
    finally {
        await admin.query(`
            DELETE gallery:${content.multiGallery};
            DELETE link:${content.multiLink};
            DELETE link:${content.oldFirstLink};
            DELETE link:${content.newerFirstLink};
            DELETE thread:${content.multiThread};
            DELETE post:${content.multiPost};
            DELETE post:${content.recentPost};
            DELETE post:${content.oldFirstPost};
            DELETE post:${content.newerFirstPost};
            DELETE post:${content.oldActivityPost};
            DELETE topic:${topics.multiType};
            DELETE topic:${topics.recent};
            DELETE topic:${topics.oldFirst};
            DELETE topic:${topics.newerFirst};
            DELETE topic:${topics.oldActivity};
            DELETE topic:${topics.unused};
        `)
    }
}, 60_000)

it("ranks Hot by active content volume inside the configured recency window", async () => {
    const suffix = Date.now().toString()
    const topics = {
        inactive: `topicFeedAInactive${suffix}`,
        single: `topicFeedSingle${suffix}`,
        volume: `topicFeedZVolume${suffix}`,
    }
    const content = {
        inactiveArchived: `topicFeedInactiveArchived${suffix}`,
        replyParent: `topicFeedReplyParent${suffix}`,
        inactiveReply: `topicFeedInactiveReply${suffix}`,
        single: `topicFeedSingleItem${suffix}`,
        volumeFirst: `topicFeedVolumeFirst${suffix}`,
        volumeSecond: `topicFeedVolumeSecond${suffix}`,
    }
    const topicIds = Object.values(topics).map(id => `topic:${id}`)
    const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const updateRecency = (recency: number) => admin.fetchRaw(
        `/api/admin/settings/${extractId(originalSettings.id)}/update`,
        {
            method: "POST",
            body: {
                ...originalSettings,
                feeds: {
                    ...originalSettings.feeds,
                    hot: { recency },
                },
            },
        },
    )

    async function readAll(sortBy: "hot" | "top") {
        const ids: string[] = []
        let offset = 0

        while (true) {
            const response = await fetch(`/api/feed/topics?sortBy=${sortBy}&pageSize=50&offset=${offset}`)
            expectStatus(response, 200)
            const page = await response.json() as FeedPage<Topic>
            ids.push(...page.items.map(topic => topic.id))
            if (!page.more) return ids
            offset += page.pageSize
        }
    }

    try {
        expectStatus(await updateRecency(24), 200)
        await admin.query(`
            LET $now = time::now();
            CREATE ONLY topic:${topics.inactive} SET visits = 1, votes.positive = [${admin.user.id}];
            CREATE ONLY topic:${topics.single} SET visits = 1, votes.positive = [${admin.user.id}];
            CREATE ONLY topic:${topics.volume} SET visits = 1, votes.positive = [${admin.user.id}];
            CREATE ONLY post:${content.inactiveArchived} SET
                user = ${admin.user.id}, title = "Archived topic activity", content = "",
                topics = [topic:${topics.inactive}], time = $now - 30m, status = "archived";
            CREATE ONLY thread:${content.replyParent} SET
                user = ${admin.user.id}, content = "Topic activity reply parent",
                topics = [], time = $now - 40m;
            CREATE ONLY thread:${content.inactiveReply} SET
                user = ${admin.user.id}, content = "Inactive topic reply",
                topics = [topic:${topics.inactive}], replyTo = thread:${content.replyParent}, time = $now - 30m;
            CREATE ONLY post:${content.single} SET
                user = ${admin.user.id}, title = "Single topic activity", content = "",
                topics = [topic:${topics.single}], time = $now - 7h;
            CREATE ONLY post:${content.volumeFirst} SET
                user = ${admin.user.id}, title = "First volume activity", content = "",
                topics = [topic:${topics.volume}], time = $now - 8h;
            CREATE ONLY post:${content.volumeSecond} SET
                user = ${admin.user.id}, title = "Second volume activity", content = "",
                topics = [topic:${topics.volume}], time = $now - 8h;
        `)

        const fixtureOrder = (order: string[]) => order.filter(id => topicIds.includes(id))
        const hotOrder = fixtureOrder(await readAll("hot"))
        const topOrder = fixtureOrder(await readAll("top"))
        expect(hotOrder.indexOf(`topic:${topics.volume}`))
            .toBeLessThan(hotOrder.indexOf(`topic:${topics.single}`))
        expect(topOrder.indexOf(`topic:${topics.volume}`))
            .toBeLessThan(topOrder.indexOf(`topic:${topics.inactive}`))
        expect(hotOrder[hotOrder.length - 1]).toBe(`topic:${topics.inactive}`)

        expectStatus(await updateRecency(6), 200)
        const shorterWindowOrder = fixtureOrder(await readAll("hot"))
        expect(shorterWindowOrder.indexOf(`topic:${topics.single}`))
            .toBeLessThan(shorterWindowOrder.indexOf(`topic:${topics.volume}`))
    }
    finally {
        try {
            await admin.query(`
                DELETE thread:${content.inactiveReply};
                DELETE thread:${content.replyParent};
                DELETE post:${content.inactiveArchived};
                DELETE post:${content.single};
                DELETE post:${content.volumeFirst};
                DELETE post:${content.volumeSecond};
                DELETE topic:${topics.inactive};
                DELETE topic:${topics.single};
                DELETE topic:${topics.volume};
            `)
        }
        finally {
            expectStatus(await admin.fetchRaw(
                `/api/admin/settings/${extractId(originalSettings.id)}/update`,
                { method: "POST", body: originalSettings },
            ), 200, "restore app settings")
        }
    }
}, 60_000)
