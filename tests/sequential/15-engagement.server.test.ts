import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { expectStatus, fetch, grabExampleServer, grabUser } from "../utils/test-server"
import { extractId, parseRecordId } from "../../shared/utils/records"
import type { AppSettings, Comment, Gallery, Link, NotificationPage, Post, User } from "../../shared/types"
import type { AlertPreview } from "../../shared/types/previews"
import { uniqueTestId } from "../utils/test-data"
import { awardCost, tokenBalanceLimit } from "../../shared/utils/tokens"

const exampleServer = await grabExampleServer("default")
const awardSender = exampleServer.users.awardSender
const awardTarget = exampleServer.users.awardTarget
const subscriber = exampleServer.users.subscriber
const follower = exampleServer.users.sampleUser01
const followedUser = exampleServer.users.sampleUser02
const concurrentAwarder = exampleServer.users.sampleUser03
const concurrentTarget = exampleServer.users.sampleUser04
const insufficientAwarder = follower
const insufficientTarget = followedUser
const admin = await grabUser("admin")
const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
const settingsPath = `/api/admin/settings/${extractId(originalSettings.id)}/update`

async function snapshotTokenBalances(): Promise<() => Promise<void>> {
    const [users] = await admin.query<{ id: string, tokens: number }[][]>(`
        SELECT id, tokens FROM user WHERE id != user:deleted AND tokens > 0;
    `)

    return async () => {
        for (const user of users ?? []) {
            await admin.query(`UPDATE ${user.id} SET tokens = ${user.tokens};`)
        }
    }
}

let restoreTokenBalances: (() => Promise<void>) | undefined

beforeAll(async () => {
    restoreTokenBalances = await snapshotTokenBalances()
    expectStatus(await admin.fetchRaw(settingsPath, {
        method: "POST",
        body: { ...originalSettings, tokens: { ...originalSettings.tokens, enabled: true } },
    }), 200, "enable token use for award workflows")
    await admin.query(`
        UPDATE ${awardSender.user.id} SET tokens = 1000;
        UPDATE ${concurrentAwarder.user.id} SET tokens = 1000;
    `)
})

afterAll(async () => {
    await admin.query("UPDATE user SET tokens = 0 WHERE id != user:deleted;")
    try {
        expectStatus(await admin.fetchRaw(settingsPath, { method: "POST", body: originalSettings }), 200, "restore token settings")
    }
    finally {
        await restoreTokenBalances?.()
    }
})

async function restoreAwardState(sender: User, target: User, senderTokens: number, targetTokens: number) {
    const message = `**${sender.name}** awarded you tokens\n> You gained 64 tokens. Don't forget to thank them!`
    await admin.query(`
        UPDATE ${sender.id} SET tokens = ${senderTokens};
        UPDATE ${target.id} SET tokens = ${targetTokens};
        IF ${target.id}.votes.awards CONTAINS ${sender.id} {
            UPDATE ${target.id} SET
                votes.awards = array::difference(votes.awards, [${sender.id}]);
        };
        DELETE notification WHERE recipient = ${target.id}
            AND context = ${target.id}
            AND message = "${message}";
    `)
}

function sendAward(sender: typeof awardSender, target: string) {
    const record = parseRecordId(target)
    if (!record) throw new Error("Award test target must be a record ID.")
    return sender.fetchRaw(`/api/award/${record.table}/${record.id}`, { method: "POST" })
}

it("follows and unfollows a user with idempotent state updates", async () => {
    const followerId = extractId(follower.user.id)
    const followedUserId = extractId(followedUser.user.id)
    const follow = () => follower.fetchRaw(`/api/user/${followedUserId}/follow`, { method: "POST" })
    const unfollow = () => follower.fetchRaw(`/api/user/${followedUserId}/unfollow`, { method: "POST" })

    try {
        const unauthenticatedFollow = await fetch(`/api/user/${followedUserId}/follow`, { method: "POST" })
        expectStatus(unauthenticatedFollow, 401)

        expectStatus((await follow()), 200)
        expectStatus((await follow()), 200)

        const followerProfileResponse = await fetch(`/api/user/${followerId}`)
        expectStatus(followerProfileResponse, 200)
        const followerProfile = await followerProfileResponse.json() as User
        expect(followerProfile.following).toContain(followedUser.user.id)

        const followedProfileResponse = await fetch(`/api/user/${followedUserId}`)
        expectStatus(followedProfileResponse, 200)
        const followedProfile = await followedProfileResponse.json() as User
        expect(followedProfile.followers).toContain(follower.user.id)

        expectStatus((await unfollow()), 200)
        expectStatus((await unfollow()), 200)

        const unfollowedFollowerResponse = await fetch(`/api/user/${followerId}`)
        const unfollowedFollower = await unfollowedFollowerResponse.json() as User
        expect(unfollowedFollower.following).not.toContain(followedUser.user.id)

        const unfollowedProfileResponse = await fetch(`/api/user/${followedUserId}`)
        const unfollowedProfile = await unfollowedProfileResponse.json() as User
        expect(unfollowedProfile.followers).not.toContain(follower.user.id)
    }
    finally {
        await unfollow()
    }
})

it("requires explicit alert opt-in and removes only the unfollowing reader's alert", async () => {
    const target = followedUser.user.id
    const reader = follower.user.id
    const targetPath = `/api/user/${extractId(target)}`
    const readerPath = `/api/user/${extractId(reader)}`
    const add = () => follower.fetchRaw<string>("/api/profile/alert/add", { method: "POST", body: { target } })
    const getAlerts = () => follower.fetch<AlertPreview[]>("/api/profile/alert")
    const targetAlert = { target: expect.objectContaining({ id: target }) }
    const readerAlert = { target: expect.objectContaining({ id: reader }) }

    try {
        for (const action of ["add", "remove"]) {
            expectStatus(await follower.fetchRaw(`/api/profile/alert/${action}`, { method: "POST" }), 400)
            expectStatus(await follower.fetchRaw(`/api/profile/alert/${action}`, {
                method: "POST",
                body: { target: "post:unsupported" },
            }), 400)
        }
        expectStatus(await follower.fetchRaw("/api/profile/alert/add", {
            method: "POST",
            body: { target: `user:missingAlert${uniqueTestId()}` },
        }), 404)

        expectStatus(await follower.fetchRaw(`${targetPath}/save`, { method: "POST" }), 200)
        expectStatus(await add(), 403)
        expect(await getAlerts()).not.toContainEqual(targetAlert)
        expectStatus(await follower.fetchRaw(`${targetPath}/follow`, { method: "POST" }), 200)
        expect(await getAlerts()).not.toContainEqual(targetAlert)

        const added = await add()
        expectStatus(added, 200)
        expect(added._data).toMatch(/^alert:/)
        expectStatus(await add(), 409)
        expect(await getAlerts()).toContainEqual({ target: { id: target, name: followedUser.user.name } })

        expectStatus(await followedUser.fetchRaw(`${readerPath}/follow`, { method: "POST" }), 200)
        expectStatus(await followedUser.fetchRaw("/api/profile/alert/add", {
            method: "POST",
            body: { target: reader },
        }), 200)

        expectStatus(await follower.fetchRaw(`${targetPath}/unfollow`, { method: "POST" }), 200)
        expect(await getAlerts()).not.toContainEqual(targetAlert)
        expect(await followedUser.fetch<AlertPreview[]>("/api/profile/alert")).toContainEqual(readerAlert)
        expectStatus(await follower.fetchRaw(`${targetPath}/follow`, { method: "POST" }), 200)
        expect(await getAlerts()).not.toContainEqual(targetAlert)

        expectStatus(await add(), 200)
        expectStatus(await follower.fetchRaw("/api/profile/filters/block", { method: "POST", body: { target } }), 200)
        expect(await getAlerts()).not.toContainEqual(targetAlert)
        expect(await followedUser.fetch<AlertPreview[]>("/api/profile/alert")).not.toContainEqual(readerAlert)
    }
    finally {
        await follower.fetchRaw("/api/profile/filters/unblock", { method: "POST", body: { target } })
        await follower.fetchRaw(`${targetPath}/unsave`, { method: "POST" })
        await follower.fetchRaw(`${targetPath}/unfollow`, { method: "POST" })
        await followedUser.fetchRaw(`${readerPath}/unfollow`, { method: "POST" })
    }
})

it("awards users and saves or removes saved subscriptions", async () => {
    const awardTargetId = extractId(awardTarget.user.id)
    const subscriberId = extractId(subscriber.user.id)

    const unauthenticatedSave = await fetch(`/api/user/${awardTargetId}/save`, { method: "POST" })
    expectStatus(unauthenticatedSave, 401)
    const unauthenticatedAward = await fetch(`/api/award/user/${awardTargetId}`, { method: "POST" })
    expectStatus(unauthenticatedAward, 401)
    expectStatus(await sendAward(awardSender, "product:unsupported"), 400)

    const missingUserId = `missingSaveTarget${uniqueTestId(12)}`
    expectStatus(await subscriber.fetchRaw(`/api/user/${missingUserId}/save`, { method: "POST" }), 404)
    expectStatus(await subscriber.fetchRaw(`/api/user/${missingUserId}/unsave`, { method: "POST" }), 404)

    const selfAward = await sendAward(awardSender, awardSender.user.id)
    expectStatus(selfAward, 400)

    const selfSave = await subscriber.fetchRaw(`/api/user/${subscriberId}/save`, { method: "POST" })
    expectStatus(selfSave, 400)

    const save = () => subscriber.fetchRaw(`/api/user/${awardTargetId}/save`, { method: "POST" })
    expectStatus((await save()), 200)
    expectStatus((await save()), 200)

    const savedProfileResponse = await fetch(`/api/user/${awardTargetId}`)
    expectStatus(savedProfileResponse, 200)
    const savedProfile = await savedProfileResponse.json() as User
    expect(savedProfile.votes.saves).toContain(subscriber.user.id)

    const unsave = () => subscriber.fetchRaw(`/api/user/${awardTargetId}/unsave`, { method: "POST" })
    expectStatus((await unsave()), 200)
    expectStatus((await unsave()), 200)

    const unsavedProfileResponse = await fetch(`/api/user/${awardTargetId}`)
    const unsavedProfile = await unsavedProfileResponse.json() as User
    expect(unsavedProfile.votes.saves).not.toContain(subscriber.user.id)

    const awarderBefore = await awardSender.fetch<User>("/api/profile/authenticate")
    const award = () => sendAward(awardSender, awardTarget.user.id)
    const awardResponse = await award()
    expectStatus(awardResponse, 200)
    expect(awardResponse._data).toEqual({ awarded: true })
    expectStatus((await award()), 409)

    const awarderAfter = await awardSender.fetch<User>("/api/profile/authenticate")
    const awardedProfile = await awardTarget.fetch<User>("/api/profile/authenticate")
    const awardedPublicProfileResponse = await fetch(`/api/user/${awardTargetId}`)
    const awardedPublicProfile = await awardedPublicProfileResponse.json() as User
    expect(awarderAfter.tokens).toBe(awarderBefore.tokens - 64)
    expect(awardedProfile.tokens).toBe(awardTarget.user.tokens + 64)
    expect(awardedPublicProfile.votes.awards).toContain(awardSender.user.id)

    const notifications = await awardTarget.fetch<NotificationPage>("/api/profile/notifications?dismissed=false&pageSize=10")
    expect(notifications.items[0]?.context).toBe(awardTarget.user.id)
    expect(notifications.items[0]?.message).toContain("You gained 64 tokens")
})

describe("award workflows", () => {
    it("blocks awards without changing balances when token use is disabled", async () => {
        const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
        const settingsPath = `/api/admin/settings/${extractId(originalSettings.id)}/update`
        const senderBefore = await awardSender.fetch<User>("/api/profile/authenticate")
        const targetBefore = await awardTarget.fetch<User>("/api/profile/authenticate")

        try {
            await admin.query("UPDATE appSettings:default SET tokens.enabled = false;")

            expectStatus(await sendAward(awardSender, awardTarget.user.id), 403)

            const senderAfter = await awardSender.fetch<User>("/api/profile/authenticate")
            const targetAfter = await awardTarget.fetch<User>("/api/profile/authenticate")
            expect(senderAfter.tokens).toBe(senderBefore.tokens)
            expect(targetAfter.tokens).toBe(targetBefore.tokens)
            expect(targetAfter.votes.awards).toEqual(targetBefore.votes.awards)
        }
        finally {
            expectStatus(await admin.fetchRaw(settingsPath, {
                method: "POST",
                body: originalSettings,
            }), 200, "restore token settings")
        }
    })

    it("allows only one of two concurrent awards and records one notification", async () => {
        const senderBefore = await concurrentAwarder.fetch<User>("/api/profile/authenticate")
        const targetBefore = await concurrentTarget.fetch<User>("/api/profile/authenticate")
        const award = () => sendAward(concurrentAwarder, concurrentTarget.user.id)

        try {
            const responses = await Promise.all([award(), award()])
            const statuses = responses.map(response => response.status).sort()
            expect(statuses).toEqual([200, 409])

            const senderAfter = await concurrentAwarder.fetch<User>("/api/profile/authenticate")
            const targetAfter = await concurrentTarget.fetch<User>("/api/profile/authenticate")
            expect(senderAfter.tokens).toBe(senderBefore.tokens - 64)
            expect(targetAfter.tokens).toBe(targetBefore.tokens + 64)
            expect(targetAfter.votes.awards.filter(id => id === concurrentAwarder.user.id)).toHaveLength(1)

            const notifications = await concurrentTarget.fetch<NotificationPage>("/api/profile/notifications?dismissed=false&pageSize=20")
            expect(notifications.items.filter(notification =>
                notification.context === concurrentTarget.user.id
                    && notification.message === `**${concurrentAwarder.user.name}** awarded you tokens\n> You gained 64 tokens. Don't forget to thank them!`,
            )).toHaveLength(1)
        }
        finally {
            await restoreAwardState(concurrentAwarder.user, concurrentTarget.user, senderBefore.tokens, targetBefore.tokens)
        }
    })

    it("awards galleries with a token transfer and notification", async () => {
        const galleryId = `galleryAward${uniqueTestId(12)}`
        const galleryRecord = `gallery:${galleryId}`
        const senderBefore = await awardSender.fetch<User>("/api/profile/authenticate")
        const authorBefore = await awardTarget.fetch<User>("/api/profile/authenticate")
        let galleryCreated = false

        try {
            await admin.query(`CREATE ONLY ${galleryRecord} SET user = ${authorBefore.id}, description = "Gallery award test";`)
            galleryCreated = true

            const selfAward = await sendAward(awardTarget, galleryRecord)
            expectStatus(selfAward, 400)

            const award = () => sendAward(awardSender, galleryRecord)
            const awardResponse = await award()
            expectStatus(awardResponse, 200)
            expect(awardResponse._data).toEqual({ awarded: true })
            expectStatus(await award(), 409)

            const gallery = await admin.fetch<Gallery>(`/api/gallery/${galleryId}`)
            const senderAfter = await awardSender.fetch<User>("/api/profile/authenticate")
            const authorAfter = await awardTarget.fetch<User>("/api/profile/authenticate")
            expect(gallery.votes.awards).toContain(senderBefore.id)
            expect(senderAfter.tokens).toBe(senderBefore.tokens - 64)
            expect(authorAfter.tokens).toBe(authorBefore.tokens + 64)

            const notifications = await awardTarget.fetch<NotificationPage>("/api/profile/notifications?dismissed=false&pageSize=20")
            const notification = notifications.items.find(item => item.context === galleryRecord)
            expect(notification?.message).toBe(
                `**${senderBefore.name}** awarded your **gallery**\n> You gained 64 tokens. Don't forget to thank them!`,
            )
        }
        finally {
            if (galleryCreated) {
                await admin.query(`
                    UPDATE ${senderBefore.id} SET tokens = ${senderBefore.tokens};
                    UPDATE ${authorBefore.id} SET tokens = ${authorBefore.tokens};
                    DELETE notification WHERE recipient = ${authorBefore.id} AND context = ${galleryRecord};
                    DELETE ${galleryRecord};
                `)
            }
        }
    })

    it("rejects content awards that exceed the recipient wallet limit", async () => {
        const galleryId = `galleryRecipientCap${uniqueTestId(12)}`
        const galleryRecord = `gallery:${galleryId}`
        const senderBefore = await awardSender.fetch<User>("/api/profile/authenticate")
        const authorBefore = await awardTarget.fetch<User>("/api/profile/authenticate")
        const cappedBalance = tokenBalanceLimit - awardCost + 1
        let galleryCreated = false

        try {
            await admin.query(`
                UPDATE ${authorBefore.id} SET tokens = ${cappedBalance};
                CREATE ONLY ${galleryRecord} SET user = ${authorBefore.id}, description = "Gallery recipient-cap test";
            `)
            galleryCreated = true

            expectStatus(await sendAward(awardSender, galleryRecord), 409)

            const senderAfter = await awardSender.fetch<User>("/api/profile/authenticate")
            const authorAfter = await awardTarget.fetch<User>("/api/profile/authenticate")
            const [[gallery]] = await admin.query<Gallery[][]>(`SELECT * FROM ${galleryRecord};`)
            expect(senderAfter.tokens).toBe(senderBefore.tokens)
            expect(authorAfter.tokens).toBe(cappedBalance)
            expect(gallery?.votes.awards).not.toContain(senderBefore.id)
        }
        finally {
            await admin.query(`
                UPDATE ${senderBefore.id} SET tokens = ${senderBefore.tokens};
                UPDATE ${authorBefore.id} SET tokens = ${authorBefore.tokens};
                DELETE notification WHERE context = ${galleryRecord};
                ${galleryCreated ? `DELETE ${galleryRecord};` : ""}
            `)
        }
    })

    it("awards links with a token transfer and notification", async () => {
        const linkId = `linkAward${uniqueTestId(12)}`
        const linkRecord = `link:${linkId}`
        const senderBefore = await awardSender.fetch<User>("/api/profile/authenticate")
        const authorBefore = await awardTarget.fetch<User>("/api/profile/authenticate")
        let linkCreated = false

        try {
            await admin.query(`
                CREATE ONLY ${linkRecord} SET
                    user = ${authorBefore.id},
                    title = "Link award test",
                    url = "https://example.invalid/award";
            `)
            linkCreated = true

            expectStatus(await sendAward(awardTarget, linkRecord), 400)
            const award = () => sendAward(awardSender, linkRecord)
            const awardResponse = await award()
            expectStatus(awardResponse, 200)
            expect(awardResponse._data).toEqual({ awarded: true })
            expectStatus(await award(), 409)

            const links = await admin.query<Link[][]>(`SELECT * FROM ${linkRecord};`)
            const senderAfter = await awardSender.fetch<User>("/api/profile/authenticate")
            const authorAfter = await awardTarget.fetch<User>("/api/profile/authenticate")
            expect(links[0]?.[0]?.votes.awards).toContain(senderBefore.id)
            expect(senderAfter.tokens).toBe(senderBefore.tokens - 64)
            expect(authorAfter.tokens).toBe(authorBefore.tokens + 64)

            const notifications = await awardTarget.fetch<NotificationPage>("/api/profile/notifications?dismissed=false&pageSize=20")
            const notification = notifications.items.find(item => item.context === linkRecord)
            expect(notification?.message).toBe(
                `**${senderBefore.name}** awarded your **link**\n> You gained 64 tokens. Don't forget to thank them!`,
            )
        }
        finally {
            if (linkCreated) {
                await admin.query(`
                    UPDATE ${senderBefore.id} SET tokens = ${senderBefore.tokens};
                    UPDATE ${authorBefore.id} SET tokens = ${authorBefore.tokens};
                    DELETE notification WHERE recipient = ${authorBefore.id} AND context = ${linkRecord};
                    DELETE ${linkRecord};
                `)
            }
        }
    })

    it("awards comments with a token transfer and notification", async () => {
        const senderBefore = await awardSender.fetch<User>("/api/profile/authenticate")
        const authorBefore = await awardTarget.fetch<User>("/api/profile/authenticate")
        const title = `Comment award test ${uniqueTestId()}`
        let postRecord: string | undefined
        let commentRecord: string | undefined

        try {
            const postResponse = await awardTarget.fetchRaw<Post["id"]>("/api/post/add", {
                method: "POST",
                body: { title, content: "Post for comment award test.", topics: [], images: [] },
            })
            expectStatus(postResponse, 200, "post creation stage")
            const post = { id: postResponse._data! }
            postRecord = post.id

            const commentResponse = await awardTarget.fetchRaw<Comment["id"]>("/api/comment/add", {
                method: "POST",
                body: { context: post.id, replyTo: post.id, content: `Comment award test ${uniqueTestId()}` },
            })
            expectStatus(commentResponse, 200, "comment creation stage")
            const comment = { id: commentResponse._data! }
            commentRecord = comment.id
            const commentId = extractId(comment.id)

            expectStatus(await fetch(`/api/award/comment/${commentId}`, { method: "POST" }), 401)
            expectStatus(await sendAward(awardTarget, comment.id), 400)

            const award = () => sendAward(awardSender, comment.id)
            const awardResponse = await award()
            expectStatus(awardResponse, 200)
            expect(awardResponse._data).toEqual({ awarded: true })
            expectStatus(await award(), 409)

            const comments = await admin.query<Array<Array<Comment>>>(`SELECT * FROM comment:${commentId};`)
            expect(comments[0]?.[0]?.votes.awards).toContain(senderBefore.id)

            const senderAfter = await awardSender.fetch<User>("/api/profile/authenticate")
            const authorAfter = await awardTarget.fetch<User>("/api/profile/authenticate")
            expect(senderAfter.tokens).toBe(senderBefore.tokens - 64)
            expect(authorAfter.tokens).toBe(authorBefore.tokens + 64)

            const notifications = await awardTarget.fetch<NotificationPage>("/api/profile/notifications?dismissed=false&pageSize=20")
            expect(notifications.items.some(notification =>
                notification.context === comment.id
                    && notification.message === `**${senderBefore.name}** awarded your **comment**\n> You gained 64 tokens. Don't forget to thank them!`,
            )).toBe(true)
        }
        finally {
            await admin.query([
                `UPDATE ${senderBefore.id} SET tokens = ${senderBefore.tokens};`,
                `UPDATE ${authorBefore.id} SET tokens = ${authorBefore.tokens};`,
                ...(commentRecord ? [`DELETE notification WHERE context = ${commentRecord};`, `DELETE ${commentRecord};`] : []),
                ...(postRecord ? [`DELETE notification WHERE context = ${postRecord};`, `DELETE ${postRecord};`] : []),
            ].join("\n"))
        }
    })

    it("rejects awards from an empty balance without changing either account", async () => {
        const senderBefore = await insufficientAwarder.fetch<User>("/api/profile/authenticate")
        const targetBefore = await insufficientTarget.fetch<User>("/api/profile/authenticate")
        await admin.query(`UPDATE ${senderBefore.id} SET tokens = 0;`)

        try {
            const awardResponse = await sendAward(insufficientAwarder, insufficientTarget.user.id)
            expectStatus(awardResponse, 409)

            const senderAfter = await insufficientAwarder.fetch<User>("/api/profile/authenticate")
            const targetAfter = await insufficientTarget.fetch<User>("/api/profile/authenticate")
            expect(senderAfter.tokens).toBe(0)
            expect(targetAfter.tokens).toBe(targetBefore.tokens)
            expect(targetAfter.votes.awards).not.toContain(insufficientAwarder.user.id)

            const notifications = await insufficientTarget.fetch<NotificationPage>("/api/profile/notifications?dismissed=false&pageSize=20")
            expect(notifications.items.some(notification =>
                notification.context === insufficientTarget.user.id
                    && notification.message === `**${insufficientAwarder.user.name}** awarded you tokens\n> You gained 64 tokens. Don't forget to thank them!`,
            )).toBe(false)
        }
        finally {
            await restoreAwardState(insufficientAwarder.user, insufficientTarget.user, senderBefore.tokens, targetBefore.tokens)
        }
    })
})

it("saves and unsaves eligible content idempotently", async () => {
    const suffix = uniqueTestId(12)
    const post = `post:contentSavePost${suffix}`
    const link = `link:contentSaveLink${suffix}`
    const thread = `thread:contentSaveThread${suffix}`
    const gallery = `gallery:contentSaveGallery${suffix}`
    const records = [post, link, thread, gallery]

    try {
        const unauthenticatedSave = await fetch(`/api/vote/${post}/save`, { method: "POST" })
        expectStatus(unauthenticatedSave, 401)
        const unauthenticatedUnsave = await fetch(`/api/vote/${post}/unsave`, { method: "POST" })
        expectStatus(unauthenticatedUnsave, 401)

        await admin.query(`
            CREATE ONLY ${post} SET user = ${awardTarget.user.id}, title = "Save post ${suffix}", content = "Save test", topics = [];
            CREATE ONLY ${link} SET user = ${awardTarget.user.id}, title = "Save link ${suffix}", url = "https://example.invalid/${suffix}";
            CREATE ONLY ${thread} SET user = ${awardTarget.user.id}, content = "Save thread ${suffix}";
            CREATE ONLY ${gallery} SET user = ${awardTarget.user.id}, title = "Save gallery ${suffix}", description = "", topics = [];
        `)

        for (const record of records) {
            const save = () => subscriber.fetchRaw(`/api/vote/${record}/save`, { method: "POST" })
            const saveResponse = await save()
            expectStatus(saveResponse, 200, `save ${record}`)
            expect(saveResponse._data).toBe(true)
            const repeatSaveResponse = await save()
            expectStatus(repeatSaveResponse, 200, `repeat save ${record}`)
            expect(repeatSaveResponse._data).toBe(true)

            const saved = await admin.query<Array<Array<{ votes: { saves: string[] } }>>>(`SELECT * FROM ${record};`)
            expect(saved[0]?.[0]?.votes.saves.filter(userId => userId === subscriber.user.id)).toHaveLength(1)

            const unsave = () => subscriber.fetchRaw(`/api/vote/${record}/unsave`, { method: "POST" })
            const unsaveResponse = await unsave()
            expectStatus(unsaveResponse, 200, `unsave ${record}`)
            expect(unsaveResponse._data).toBe(true)
            const repeatUnsaveResponse = await unsave()
            expectStatus(repeatUnsaveResponse, 200, `repeat unsave ${record}`)
            expect(repeatUnsaveResponse._data).toBe(true)

            const unsaved = await admin.query<Array<Array<{ votes: { saves: string[] } }>>>(`SELECT * FROM ${record};`)
            expect(unsaved[0]?.[0]?.votes.saves).not.toContain(subscriber.user.id)
        }

        const unsupportedSave = await subscriber.fetchRaw(`/api/vote/comment:unsupported${suffix}/save`, { method: "POST" })
        expectStatus(unsupportedSave, 400)
    }
    finally {
        await admin.query(records.map(record => `DELETE ${record};`).join("\n"))
    }
})