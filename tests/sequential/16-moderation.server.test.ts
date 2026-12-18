import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { AppSettings, Comment, Gallery, Link, ModeratorLog, Moderation, ModerationRequest, NotificationPage, Post, Thread } from "../../shared/types"
import { expectStatus, fetch, grabExampleServer, grabUser } from "../utils/test-server"
import { extractId } from "../../shared/utils/records"
import { uniqueTestId } from "../utils/test-data"
import { test as itWithSettings } from "../utils/vitest-fixtures"

const admin = await grabUser("admin")
const exampleServer = await grabExampleServer("default")
const member = exampleServer.users.sampleUser03
const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
const settingsPath = `/api/admin/settings/${extractId(originalSettings.id)}/update`

beforeAll(async () => {
    expectStatus(await admin.fetchRaw(settingsPath, {
        method: "POST",
        body: { ...originalSettings, threads: { ...originalSettings.threads, enabled: true } },
    }), 200, "enable threads for moderation workflows")
})

afterAll(async () => {
    expectStatus(await admin.fetchRaw(settingsPath, { method: "POST", body: originalSettings }), 200, "restore thread publishing setting")
})

async function createModerationRequest(suffix: string) {
    const topicId = `contractTopic${suffix}`
    const requestId = `contractRequest${suffix}`
    await admin.query(`
        CREATE ONLY topic:${topicId} SET posts = [], threads = [];
        CREATE ONLY moderationRequest:${requestId} SET
            topic = topic:${topicId},
            user = ${member.user.id};
    `)
    return { topicId, requestId }
}

async function removeModerationRequests(items: Array<{ topicId: string, requestId: string }>) {
    if (items.length === 0) return

    const statements = items.flatMap(({ topicId, requestId }) => [
        `DELETE notification WHERE context = topic:${topicId};`,
        `DELETE moderatorLog WHERE target = moderationRequest:${requestId};`,
        `DELETE moderationRequest:${requestId};`,
        `DELETE topic:${topicId};`,
    ])
    await admin.query(statements.join("\n"))
}

async function getModeratorLogs(requestId: string) {
    const results = await admin.query<ModeratorLog[][]>(`SELECT * FROM moderatorLog WHERE target = moderationRequest:${requestId};`)
    return results[0] ?? []
}

itWithSettings("uses the current site settings for slow-mode intervals", async ({ appSettings }) => {
    const postId = `slowModeSettings${uniqueTestId(12)}`
    const target = `post:${postId}`
    const applySlowMode = () => admin.fetchRaw<Pick<Moderation, "subject" | "slowed">>(`/api/moderation/post/${postId}/slow/apply`, {
        method: "POST",
        body: { interval: 45 },
    })

    try {
        await admin.query(`CREATE ONLY ${target} SET user = ${admin.user.id}, title = "Configured slow mode", content = "";`)
        expectStatus(await applySlowMode(), 400, "reject an interval outside the current settings")

        expectStatus(await appSettings.update({
            ...appSettings.original,
            moderation: { ...appSettings.original.moderation, slowModes: [45] },
        }), 200)

        const applied = await applySlowMode()
        expectStatus(applied, 200, "accept the newly configured interval")
        expect(applied._data).toMatchObject({ subject: target, slowed: 45 })
    }
    finally {
        await admin.query(`DELETE moderatorLog WHERE target = ${target}; DELETE moderation WHERE subject = ${target}; DELETE ${target};`)
    }
})

async function getControlLogs(targets: string[]) {
    const results = await admin.query<ModeratorLog[][]>(`SELECT * FROM moderatorLog WHERE target IN [${targets.join(", ")}];`)
    return results[0] ?? []
}

describe("moderator access controls", () => {
    it("restricts moderation requests to moderators", async () => {
        const listResponse = await member.fetchRaw("/api/moderator/request")
        expectStatus(listResponse, 403)

        const approvalResponse = await member.fetchRaw("/api/moderator/request/missing/approve", { method: "POST" })
        expectStatus(approvalResponse, 403)
    })

    it("lists other users' moderation requests only for assigned topics", async () => {
        const moderator = exampleServer.users.unassignedModerator
        const suffix = uniqueTestId(12)
        const fixtures: Array<Awaited<ReturnType<typeof createModerationRequest>>> = []

        try {
            const assigned = await createModerationRequest(`${suffix}Assigned`)
            fixtures.push(assigned)
            const unassigned = await createModerationRequest(`${suffix}Unassigned`)
            fixtures.push(unassigned)
            await admin.query(`UPDATE topic:${assigned.topicId} SET moderators = [${moderator.user.id}];`)

            const requests = await moderator.fetch<ModerationRequest[]>("/api/moderator/request")
            expect(requests.map(request => request.id)).toContain(`moderationRequest:${assigned.requestId}`)
            expect(requests.map(request => request.id)).not.toContain(`moderationRequest:${unassigned.requestId}`)
            expect(requests.find(request => request.id === `moderationRequest:${assigned.requestId}`)?.topic).toBe(`topic:${assigned.topicId}`)
        }
        finally {
            await removeModerationRequests(fixtures)
        }
    })

    it("restricts the moderator log to administrators", async () => {
        const anonymousResponse = await fetch("/api/admin/logs/moderator")
        expectStatus(anonymousResponse, 401)

        const memberResponse = await member.fetchRaw("/api/admin/logs/moderator")
        expectStatus(memberResponse, 403)

        const logs = await admin.fetch<ModeratorLog[]>("/api/admin/logs/moderator")
        expect(Array.isArray(logs)).toBe(true)
        expect(logs.length).toBeLessThanOrEqual(100)
    })

})
describe("topic lock controls", () => {
    it("allows administrators to tag and lock links", async () => {
        const linkId = `moderatedLink${uniqueTestId(12)}`
        const linkRecord = `link:${linkId}`

        try {
            await admin.query(`
                CREATE ONLY ${linkRecord} SET
                    user = ${admin.user.id},
                    title = "Moderated link test",
                    url = "https://example.invalid/moderated";
            `)

            expectStatus(await admin.fetchRaw(`/api/link/${linkId}/tag/add`, {
                method: "POST",
                body: { tag: "spoiler" },
            }), 204)
            const link = await admin.fetch<Link>(`/api/link/${linkId}`)
            expect(link.tags).toContain("spoiler")

            const lock = await admin.fetchRaw<Pick<Moderation, "subject" | "locked">>(`/api/moderation/link/${linkId}/lock/apply`, {
                method: "POST",
                body: { scope: "item" },
            })
            expectStatus(lock, 200)
            expect(lock._data).toMatchObject({ subject: linkRecord, locked: "item" })
        }
        finally {
            await admin.query(`
                DELETE moderatorLog WHERE target = ${linkRecord};
                DELETE moderation WHERE subject = ${linkRecord};
                DELETE ${linkRecord};
            `)
        }
    })

    it("authorizes lock controls by topic and audits lock and unlock transitions", async () => {
        const topicId = `controlTopic${uniqueTestId(12)}`
        const galleryId = `controlGallery${uniqueTestId(12)}`
        const originalRoles = JSON.stringify(member.user.roles)
        let postId: string | undefined
        let commentId: string | undefined
        let threadId: string | undefined

        try {
            await admin.query(`CREATE ONLY topic:${topicId} SET moderators = [];`)
            await admin.query(`UPDATE topic:${topicId} SET moderation = { maxPostInterval: 0, priorityReportThreshold: 5 };`)
            const postResponse = await admin.fetchRaw<Post["id"]>("/api/post/add", {
                method: "POST",
                body: {
                    title: `Lock controls ${uniqueTestId()}`,
                    content: "Topic-scoped moderation control test.",
                    topics: [`topic:${topicId}`],
                    images: [],
                },
            })
            expectStatus(postResponse, 200, "post creation stage")
            const post = { id: postResponse._data! }
            postId = extractId(post.id)

            const commentResponse = await admin.fetchRaw<Comment["id"]>("/api/comment/add", {
                method: "POST",
                body: { context: post.id, replyTo: post.id, content: `Control comment ${uniqueTestId()}` },
            })
            expectStatus(commentResponse, 200, "comment creation stage")
            const comment = { id: commentResponse._data! }
            commentId = extractId(comment.id)

            await admin.query(`
                CREATE ONLY gallery:${galleryId} SET
                    user = ${admin.user.id},
                    description = "Lock control test.",
                    topics = [topic:${topicId}],
                    images = [],
                    status = "archived";
            `)

            const noRoleResponse = await member.fetchRaw(`/api/moderation/post/${postId}/lock/apply`, {
                method: "POST",
                body: { scope: "item" },
            })
            expectStatus(noRoleResponse, 403, "role authorization stage")
            expectStatus(await member.fetchRaw(`/api/moderation/post/${postId}`), 403, "control state role authorization stage")

            await admin.query(`
                UPDATE ${member.user.id} SET roles += "moderator";
            `)

            const unassignedResponse = await member.fetchRaw(`/api/moderation/post/${postId}/lock/apply`, {
                method: "POST",
                body: { scope: "item" },
            })
            expectStatus(unassignedResponse, 403, "topic assignment stage")
            expectStatus(await member.fetchRaw(`/api/moderation/post/${postId}`), 403, "control state topic assignment stage")

            const unassignedTagResponse = await member.fetchRaw(`/api/post/${postId}/tag/add`, {
                method: "POST",
                body: { tag: "nsfw" },
            })
            expectStatus(unassignedTagResponse, 403, "tag topic assignment stage")

            await admin.query(`UPDATE topic:${topicId} SET moderators += ${member.user.id};`)

            const addPostTagResponse = await member.fetchRaw(`/api/post/${postId}/tag/add`, {
                method: "POST",
                body: { tag: "nsfw" },
            })
            expectStatus(addPostTagResponse, 204, "moderator post tag stage")
            expect((await member.fetch<Post>(`/api/post/${postId}`)).tags).toEqual(["nsfw"])

            const addGalleryTagResponse = await member.fetchRaw(`/api/gallery/${galleryId}/tag/add`, {
                method: "POST",
                body: { tag: "spoiler" },
            })
            expectStatus(addGalleryTagResponse, 204, "moderator gallery tag stage")
            expect((await member.fetch<Gallery>(`/api/gallery/${galleryId}`)).tags).toEqual(["spoiler"])

            const setPostSlowMode = await member.fetchRaw<Pick<Moderation, "subject" | "slowed">>(`/api/moderation/post/${postId}/slow/apply`, {
                method: "POST",
                body: { interval: 60 },
            })
            expectStatus(setPostSlowMode, 200, "post slow-mode selection stage")
            expect(setPostSlowMode._data).toMatchObject({ subject: post.id, slowed: 60 })

            const unavailableSlowMode = await member.fetchRaw(`/api/moderation/post/${postId}/slow/apply`, {
                method: "POST",
                body: { interval: 45 },
            })
            expectStatus(unavailableSlowMode, 400, "admin-configured interval stage")

            const changeSlowMode = await member.fetchRaw(`/api/moderation/post/${postId}/slow/apply`, {
                method: "POST",
                body: { interval: 300 },
            })
            expectStatus(changeSlowMode, 409, "active slow-mode change stage")

            const invalidScopeResponse = await member.fetchRaw(`/api/moderation/comment/${commentId}/lock/apply`, {
                method: "POST",
                body: { scope: "chain" },
            })
            expectStatus(invalidScopeResponse, 400, "scope validation stage")

            const lockPostResponse = await member.fetchRaw<Pick<Moderation, "subject" | "locked">>(`/api/moderation/post/${postId}/lock/apply`, {
                method: "POST",
                body: { scope: "item" },
            })
            expectStatus(lockPostResponse, 200, "post lock stage")
            expect(lockPostResponse._data).toMatchObject({ subject: post.id, locked: "item" })

            const controlState = await member.fetch<Pick<Moderation, "locked" | "slowed">[]>(`/api/moderation/post/${postId}`)
            expect(controlState).toMatchObject([{ locked: "item", slowed: 60 }])
            expect(controlState).not.toHaveProperty("logs")

            const duplicateLockResponse = await member.fetchRaw(`/api/moderation/post/${postId}/lock/apply`, {
                method: "POST",
                body: { scope: "item" },
            })
            expectStatus(duplicateLockResponse, 409, "duplicate lock stage")

            const unlockPostResponse = await member.fetchRaw(`/api/moderation/post/${postId}/lock/clear`, { method: "POST" })
            expectStatus(unlockPostResponse, 200, "post unlock stage")
            const remainingPostControls = await admin.query<Moderation[][]>(`SELECT * FROM moderation WHERE subject = post:${postId};`)
            expect(remainingPostControls[0]?.[0]).toMatchObject({ subject: post.id, slowed: 60 })
            expect(remainingPostControls[0]?.[0]?.locked).toBeUndefined()

            expectStatus(await member.fetchRaw(`/api/moderation/post/${postId}/slow/clear`, { method: "POST" }), 200)
            const clearedPostControls = await admin.query<Moderation[][]>(`SELECT * FROM moderation WHERE subject = post:${postId};`)
            expect(clearedPostControls[0]).toHaveLength(0)

            const reappliedSlowMode = await member.fetchRaw<Pick<Moderation, "subject" | "slowed">>(`/api/moderation/post/${postId}/slow/apply`, {
                method: "POST",
                body: { interval: 300 },
            })
            expectStatus(reappliedSlowMode, 200, "slow-mode reapply after clear stage")
            expect(reappliedSlowMode._data).toMatchObject({ subject: post.id, slowed: 300 })
            expectStatus(await member.fetchRaw(`/api/moderation/post/${postId}/slow/clear`, { method: "POST" }), 200)
            const resetPostControls = await admin.query<Moderation[][]>(`SELECT * FROM moderation WHERE subject = post:${postId};`)
            expect(resetPostControls[0]).toHaveLength(0)

            const lockCommentResponse = await member.fetchRaw<Pick<Moderation, "subject" | "locked">>(`/api/moderation/comment/${commentId}/lock/apply`, {
                method: "POST",
                body: { scope: "item" },
            })
            expectStatus(lockCommentResponse, 200, "comment-context authorization stage")
            expect(lockCommentResponse._data).toMatchObject({ subject: comment.id, locked: "item" })
            expectStatus(await member.fetchRaw(`/api/moderation/comment/${commentId}/lock/clear`, { method: "POST" }), 200)

            const lockGalleryResponse = await member.fetchRaw<Pick<Moderation, "subject" | "locked">>(`/api/moderation/gallery/${galleryId}/lock/apply`, {
                method: "POST",
                body: { scope: "item" },
            })
            expectStatus(lockGalleryResponse, 200, "gallery topic authorization stage")
            expect(lockGalleryResponse._data).toMatchObject({ subject: `gallery:${galleryId}`, locked: "item" })
            expectStatus(await member.fetchRaw(`/api/moderation/gallery/${galleryId}/lock/clear`, { method: "POST" }), 200)

            const threadResponse = await admin.fetchRaw<Thread["id"]>("/api/thread/add", {
                method: "POST",
                body: { content: `Global admin lock ${uniqueTestId()}`, topics: [`topic:${topicId}`], images: [] },
            })
            expectStatus(threadResponse, 200, "thread creation stage")
            threadId = extractId(threadResponse._data!)
            const addThreadTagResponse = await member.fetchRaw(`/api/thread/${threadId}/tag/add`, {
                method: "POST",
                body: { tag: "spoiler" },
            })
            expectStatus(addThreadTagResponse, 204, "moderator thread tag stage")
            expect((await member.fetch<Thread>(`/api/thread/${threadId}`)).tags).toEqual(["spoiler"])

            const setThreadSlowMode = await admin.fetchRaw<Pick<Moderation, "subject" | "slowed">>(`/api/moderation/thread/${threadId}/slow/apply`, {
                method: "POST",
                body: { interval: 30 },
            })
            expectStatus(setThreadSlowMode, 200, "admin-global thread slow-mode stage")
            expect(setThreadSlowMode._data).toMatchObject({ subject: threadResponse._data!, slowed: 30 })

            const unsupportedThreadChainLock = await admin.fetchRaw(`/api/moderation/thread/${threadId}/lock/apply`, {
                method: "POST",
                body: { scope: "chain" },
            })
            expectStatus(unsupportedThreadChainLock, 400, "deferred thread chain lock stage")

            const lockThreadResponse = await admin.fetchRaw<Pick<Moderation, "subject" | "locked">>(`/api/moderation/thread/${threadId}/lock/apply`, {
                method: "POST",
                body: { scope: "item" },
            })
            expectStatus(lockThreadResponse, 200, "admin global lock stage")
            expect(lockThreadResponse._data).toMatchObject({ subject: threadResponse._data!, locked: "item" })
            const lockedThread = await admin.fetch<Thread>(`/api/thread/${threadId}`)
            expect(lockedThread.moderation).toMatchObject({ locked: "item", slowed: 30 })
            expectStatus(await admin.fetchRaw(`/api/moderation/thread/${threadId}/lock/clear`, { method: "POST" }), 200)
            expectStatus(await admin.fetchRaw(`/api/moderation/thread/${threadId}/slow/clear`, { method: "POST" }), 200)

            const targets = [post.id, comment.id, `gallery:${galleryId}`, threadResponse._data!]
            const logs = await getControlLogs(targets)
            expect(logs).toHaveLength(14)
            expect(logs).toEqual(expect.arrayContaining([
                expect.objectContaining({
                    actor: member.user.id,
                    action: "moderation.slowed.set",
                    target: post.id,
                    details: { slowMode: { before: "disabled", after: 60 } },
                }),
                expect.objectContaining({
                    actor: member.user.id,
                    action: "moderation.slowed.cleared",
                    target: post.id,
                    details: { slowMode: { before: 60, after: "disabled" } },
                }),
                expect.objectContaining({
                    actor: member.user.id,
                    action: "moderation.slowed.set",
                    target: post.id,
                    details: { slowMode: { before: "disabled", after: 300 } },
                }),
                expect.objectContaining({
                    actor: member.user.id,
                    action: "moderation.slowed.cleared",
                    target: post.id,
                    details: { slowMode: { before: 300, after: "disabled" } },
                }),
                expect.objectContaining({
                    actor: member.user.id,
                    action: "moderation.locked",
                    target: post.id,
                    details: { lock: { before: "unlocked", after: "item" } },
                }),
                expect.objectContaining({
                    actor: member.user.id,
                    action: "moderation.unlocked",
                    target: post.id,
                    details: { lock: { before: "item", after: "unlocked" } },
                }),
                expect.objectContaining({
                    actor: member.user.id,
                    action: "moderation.locked",
                    target: comment.id,
                    details: { lock: { before: "unlocked", after: "item" } },
                }),
                expect.objectContaining({
                    actor: member.user.id,
                    action: "moderation.unlocked",
                    target: comment.id,
                    details: { lock: { before: "item", after: "unlocked" } },
                }),
                expect.objectContaining({
                    actor: member.user.id,
                    action: "moderation.locked",
                    target: `gallery:${galleryId}`,
                    details: { lock: { before: "unlocked", after: "item" } },
                }),
                expect.objectContaining({
                    actor: member.user.id,
                    action: "moderation.unlocked",
                    target: `gallery:${galleryId}`,
                    details: { lock: { before: "item", after: "unlocked" } },
                }),
                expect.objectContaining({
                    actor: admin.user.id,
                    action: "moderation.locked",
                    target: threadResponse._data!,
                    details: { lock: { before: "unlocked", after: "item" } },
                }),
                expect.objectContaining({
                    actor: admin.user.id,
                    action: "moderation.unlocked",
                    target: threadResponse._data!,
                    details: { lock: { before: "item", after: "unlocked" } },
                }),
                expect.objectContaining({
                    actor: admin.user.id,
                    action: "moderation.slowed.set",
                    target: threadResponse._data!,
                    details: { slowMode: { before: "disabled", after: 30 } },
                }),
                expect.objectContaining({
                    actor: admin.user.id,
                    action: "moderation.slowed.cleared",
                    target: threadResponse._data!,
                    details: { slowMode: { before: 30, after: "disabled" } },
                }),
            ]))
        }
        finally {
            const contentSubjects = [
                ...(postId ? [`post:${postId}`] : []),
                ...(commentId ? [`comment:${commentId}`] : []),
                `gallery:${galleryId}`,
            ]
            const auditTargets = [
                ...contentSubjects,
                ...(threadId ? [`thread:${threadId}`] : []),
            ]
            await admin.query([
                `UPDATE ${member.user.id} SET roles = ${originalRoles};`,
                ...(auditTargets.length ? [`DELETE moderatorLog WHERE target IN [${auditTargets.join(", ")}];`] : []),
                ...(contentSubjects.length ? [`DELETE moderation WHERE subject IN [${contentSubjects.join(", ")}];`] : []),
                ...(threadId ? [`DELETE moderation WHERE subject = thread:${threadId};`, `DELETE thread:${threadId};`] : []),
                ...(commentId ? [`DELETE notification WHERE context = comment:${commentId};`, `DELETE notification WHERE context = post:${postId};`, `DELETE comment:${commentId};`] : []),
                ...(postId ? [`DELETE post:${postId};`] : []),
                `DELETE gallery:${galleryId};`,
                `DELETE topic:${topicId};`,
            ].join("\n"))
        }
    }, 15_000)

})
describe("moderation review outcomes", () => {
    it("records approvals and rejects duplicate approvals", async () => {
        const testRequest = await createModerationRequest(`Approval${uniqueTestId(12)}`)
        const moderator = exampleServer.users.unassignedModerator

        try {
            await admin.query(`UPDATE topic:${testRequest.topicId} SET moderators = [${moderator.user.id}];`)
            const approve = () => moderator.fetchRaw(`/api/moderator/request/${testRequest.requestId}/approve`, { method: "POST" })
            expectStatus((await approve()), 200)
            expectStatus((await approve()), 409)

            const requests = await admin.fetch<ModerationRequest[]>("/api/moderator/request")
            const request = requests.find(item => item.id === `moderationRequest:${testRequest.requestId}`)
            expect(request?.approvals).toEqual([moderator.user.id])
            expect(request?.denials).toEqual([])
            expect(request?.closed).toBe(false)
            const logs = await getModeratorLogs(testRequest.requestId)
            expect(logs).toHaveLength(1)
            expect(logs[0]).toMatchObject({
                actor: moderator.user.id,
                action: "moderation.request.approved",
                target: `moderationRequest:${testRequest.requestId}`,
                details: { topic: `topic:${testRequest.topicId}`, applicant: member.user.id },
            })
        }
        finally {
            await removeModerationRequests([testRequest])
        }
    })

    it("lets an admin approve below the threshold and notifies the applicant", async () => {
        const testRequest = await createModerationRequest(`ApprovalNotice${uniqueTestId(12)}`)
        const memberWasModerator = member.user.roles.includes("moderator")
        const settingsResponse = await fetch("/api/settings/default")
        expectStatus(settingsResponse, 200)
        const settings = await settingsResponse.json() as AppSettings

        try {
            expect(settings.moderation.threshold).toBeGreaterThan(1)
            const response = await admin.fetchRaw<{ approved: boolean }>(`/api/moderator/request/${testRequest.requestId}/approve`, { method: "POST" })
            expectStatus(response, 200)
            expect(response._data?.approved).toBe(true)

            const requests = await admin.fetch<ModerationRequest[]>("/api/moderator/request")
            expect(requests.find(request => request.id === `moderationRequest:${testRequest.requestId}`)).toMatchObject({
                approvals: [admin.user.id],
                closed: true,
                user: { roles: expect.arrayContaining(["moderator"]) },
            })

            const notifications = await member.fetch<NotificationPage>("/api/profile/notifications?dismissed=false&pageSize=100")
            const notification = notifications.items.find(item => item.context === `topic:${testRequest.topicId}`)
            expect(notification?.message).toContain("Your moderation request was approved")
            expect(notification?.message).toContain(`> You can now moderate the topic ${testRequest.topicId}.`)
        }
        finally {
            if (!memberWasModerator) {
                await admin.query(`UPDATE ${member.user.id} SET roles -= "moderator";`)
            }
            await removeModerationRequests([testRequest])
        }
    })

    it.each([
        { rule: "the threshold is met", adminApproval: false },
        { rule: "an admin already approved below the threshold", adminApproval: true },
    ])("reconciles existing approvals when $rule", async ({ adminApproval }) => {
        const testRequest = await createModerationRequest(`Reconcile${uniqueTestId(12)}${adminApproval ? "Admin" : "Threshold"}`)
        const memberWasModerator = member.user.roles.includes("moderator")
        const settingsResponse = await fetch("/api/settings/default")
        expectStatus(settingsResponse, 200)
        const settings = await settingsResponse.json() as AppSettings
        const approvalIds = adminApproval
            ? [admin.user.id]
            : Object.values(exampleServer.users)
                .filter(session => session.user.id !== member.user.id && !session.user.roles.includes("admin"))
                .slice(0, settings.moderation.threshold)
                .map(session => session.user.id)

        try {
            if (adminApproval) expect(approvalIds.length).toBeLessThan(settings.moderation.threshold)
            else expect(approvalIds).toHaveLength(settings.moderation.threshold)

            await admin.query(`
                UPDATE moderationRequest:${testRequest.requestId} SET
                    approvals = [${approvalIds.join(", ")}];
            `)

            const requests = await admin.fetch<ModerationRequest[]>("/api/moderator/request")
            const request = requests.find(item => item.id === `moderationRequest:${testRequest.requestId}`)
            expect(request?.approvals).toEqual(approvalIds)
            expect(request?.closed).toBe(true)
            expect(request?.user.roles).toContain("moderator")

            const notifications = await member.fetch<NotificationPage>("/api/profile/notifications?dismissed=false&pageSize=100")
            const notification = notifications.items.find(item => item.context === `topic:${testRequest.topicId}`)
            expect(notification?.message).toContain("Your moderation request was approved")
            expect(notification?.message).toContain(`> You can now moderate the topic ${testRequest.topicId}.`)
        }
        finally {
            if (!memberWasModerator) {
                await admin.query(`UPDATE ${member.user.id} SET roles -= "moderator";`)
            }
            await removeModerationRequests([testRequest])
        }
    })

    itWithSettings("reconciles pending approvals when the saved threshold is lowered", async ({ appSettings }) => {
        const request = await createModerationRequest(`LowerThreshold${uniqueTestId(12)}`)
        const moderator = exampleServer.users.unassignedModerator
        const memberWasModerator = member.user.roles.includes("moderator")

        try {
            expect(appSettings.original.moderation.threshold).toBeGreaterThan(1)
            await admin.query(`UPDATE moderationRequest:${request.requestId} SET approvals = [${moderator.user.id}];`)

            expectStatus(await appSettings.update({
                ...appSettings.original,
                moderation: { ...appSettings.original.moderation, threshold: 1 },
            }), 200)

            const [[savedRequest]] = await admin.query<Pick<ModerationRequest, "closed" | "approvals">[][]>(`
                SELECT closed, approvals FROM moderationRequest:${request.requestId};
            `)
            expect(savedRequest).toMatchObject({ closed: true, approvals: [moderator.user.id] })
            const [[topic]] = await admin.query<{ moderators: string[] }[][]>(`SELECT moderators FROM topic:${request.topicId};`)
            expect(topic?.moderators).toContain(member.user.id)
        }
        finally {
            if (!memberWasModerator) {
                await admin.query(`UPDATE ${member.user.id} SET roles -= "moderator";`)
            }
            await removeModerationRequests([request])
        }
    })

    it("does not re-review pending moderation approvals when appearance colors change", async () => {
        const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
        const approvalIds = Object.values(exampleServer.users)
            .filter(session => session.user.id !== member.user.id && !session.user.roles.includes("admin"))
            .slice(0, originalSettings.moderation.threshold)
            .map(session => session.user.id)
        const testRequest = await createModerationRequest(`Appearance${uniqueTestId(12)}`)
        const memberWasModerator = member.user.roles.includes("moderator")
        const updatedSettings: AppSettings = {
            ...originalSettings,
            appearance: {
                ...originalSettings.appearance,
                colors: {
                    ...originalSettings.appearance.colors,
                    primary: originalSettings.appearance.colors.primary === "#123456" ? "#654321" : "#123456",
                },
            },
        }

        try {
            expect(approvalIds).toHaveLength(originalSettings.moderation.threshold)
            await admin.query(`
                UPDATE moderationRequest:${testRequest.requestId} SET
                    approvals = [${approvalIds.join(", ")}];
            `)

            expectStatus(await admin.fetchRaw(
                `/api/admin/settings/${extractId(originalSettings.id)}/update`,
                { method: "POST", body: updatedSettings },
            ), 200)
            const requestRows = await admin.query<{ closed: boolean }[][]>(
                `SELECT closed FROM moderationRequest:${testRequest.requestId};`,
            )
            expect(requestRows[0]?.[0]?.closed).toBe(false)
        }
        finally {
            expectStatus(await admin.fetchRaw(
                `/api/admin/settings/${extractId(originalSettings.id)}/update`,
                { method: "POST", body: originalSettings },
            ), 200, "restore app settings")
            if (!memberWasModerator) {
                await admin.query(`UPDATE ${member.user.id} SET roles -= "moderator";`)
            }
            await removeModerationRequests([testRequest])
        }
    })

    it("records denials and rejects duplicate denials", async () => {
        const testRequest = await createModerationRequest(`Denial${uniqueTestId(12)}`)

        try {
            const deny = () => admin.fetchRaw(`/api/moderator/request/${testRequest.requestId}/deny`, { method: "POST" })
            expectStatus((await deny()), 200)
            expectStatus((await deny()), 409)

            const requests = await admin.fetch<ModerationRequest[]>("/api/moderator/request")
            const request = requests.find(item => item.id === `moderationRequest:${testRequest.requestId}`)
            expect(request?.approvals).toEqual([])
            expect(request?.denials).toContain(admin.user.id)
            expect(request?.closed).toBe(false)
            const logs = await getModeratorLogs(testRequest.requestId)
            expect(logs).toHaveLength(1)
            expect(logs[0]).toMatchObject({
                actor: admin.user.id,
                action: "moderation.request.denied",
                target: `moderationRequest:${testRequest.requestId}`,
                details: { topic: `topic:${testRequest.topicId}`, applicant: member.user.id },
            })
        }
        finally {
            await removeModerationRequests([testRequest])
        }
    })
})