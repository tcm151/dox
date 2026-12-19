import { describe, expect, it, vi } from "vitest"
import type { Account, Comment, NotificationPage, Post, Thread, UserSettings } from "../../shared/types"
import { extractId } from "../../shared/utils/records"
import { test as itWithSettings } from "../utils/vitest-fixtures"
import { stubDatabaseQuery } from "../utils/test-database-query"
import { expectStatus, grabExampleServer, grabUser } from "../utils/test-server"
import { toUserSettingsUpdate, uniqueTestId } from "../utils/test-data"

const admin = await grabUser("admin")
const exampleServer = await grabExampleServer("default")
const recipient = exampleServer.users.threadAuthor
const sender = exampleServer.users.commentAuthor

type ScheduledEmail = {
    id: string
    recipient: string
    subject: string
    text: string
    html: string
}

async function saveNotifications(notifications: UserSettings["notifications"]) {
    const settings = await recipient.fetch<UserSettings>("/api/profile/settings")
    const response = await recipient.fetchRaw("/api/profile/settings/update", {
        method: "PUT",
        body: { ...toUserSettingsUpdate(settings), notifications },
    })
    expectStatus(response, 200, "save notification preferences")
    return await recipient.fetch<UserSettings>("/api/profile/settings")
}

async function getQueuedEmails(marker: string) {
    const results = await admin.query<Array<Array<ScheduledEmail>>>(
        `SELECT id, recipient, subject, text, html FROM scheduledEmail WHERE text CONTAINS "${marker}";`,
    )
    return results[0] ?? []
}

async function createNotification(recipientId: string, message: string, viewed: boolean) {
    const results = await admin.query<Array<Array<Notification>>>(`
        RETURN CREATE notification SET
            recipient = ${recipientId},
            context = ${recipientId},
            message = ${JSON.stringify(message)},
            viewed = ${viewed};
    `)
    const notification = results[0]?.[0]
    if (!notification) throw new Error(`Failed to create notification: ${message}`)
    return notification
}

describe("notification workflows", () => {
    itWithSettings("queues notification email only when enabled, independently of in-app notifications", async ({ appSettings }) => {
        expectStatus(await appSettings.update({
            ...appSettings.original,
            threads: { ...appSettings.original.threads, enabled: true },
        }), 200, "enable threads for notification test")
        const originalSettings = await recipient.fetch<UserSettings>("/api/profile/settings")
        expect(originalSettings.notifications.email).toBe(false)

        const suffix = uniqueTestId()
        const emailEnabledMarker = `email_enabled_${suffix}`
        const quotedMarker = `quoted_${suffix}`
        const emailDisabledMarker = `email_disabled_${suffix}`
        let parentId: string | undefined
        const replyIds: string[] = []

        try {
            const parentResponse = await recipient.fetchRaw<Thread["id"]>("/api/thread/add", {
                method: "POST",
                body: { content: `notification email test ${suffix}`, topics: [], images: [] },
            })
            expectStatus(parentResponse, 200, "create notification test thread")
            parentId = extractId(parentResponse._data!)

            const emailEnabledSettings = await saveNotifications({ inApp: false, email: true })
            expect(emailEnabledSettings.notifications).toEqual({ inApp: false, email: true })

            const emailEnabledReply = await sender.fetchRaw<Thread["id"]>(`/api/thread/${parentId}/reply`, {
                method: "POST",
                body: { content: `**${emailEnabledMarker}**\n\n> ${quotedMarker}\n\n<script>alert("unsafe")</script>` },
            })
            expectStatus(emailEnabledReply, 200, "reply while email notifications are enabled")
            const firstReply = emailEnabledReply._data!
            replyIds.push(firstReply)

            const firstEmails = await getQueuedEmails(emailEnabledMarker)
            expect(firstEmails).toHaveLength(1)
            const account = await recipient.fetch<Account>("/api/profile/account")
            expect(firstEmails[0].recipient).toBe(account.email)
            expect(firstEmails[0].subject).toBe(`${sender.user.name} replied to you`)
            expect(firstEmails[0].text).toContain(`${sender.user.name} replied to you`)
            expect(firstEmails[0].text).toContain(emailEnabledMarker)
            expect(firstEmails[0].text).not.toContain(`**${emailEnabledMarker}**`)
            expect(firstEmails[0].html).toContain(`<strong>${sender.user.name}</strong> replied to you`)
            expect(firstEmails[0].html).toContain(`<strong>${emailEnabledMarker}</strong>`)
            expect(firstEmails[0].html).toContain('<blockquote style="margin: 0.5rem 0 1rem;')
            expect(firstEmails[0].html).toContain("border-left: 3px solid #E0E0E2")
            expect(firstEmails[0].html).toContain("background-color: #F0F0F1")
            expect(firstEmails[0].html).toContain("<blockquote>")
            expect(firstEmails[0].html).toContain(`<p>${quotedMarker}</p>`)
            expect(firstEmails[0].html).not.toContain("<script")
            expect(firstEmails[0].html).not.toContain("{{notification.")
            expect(firstEmails[0].html).toContain("View Thread")
            expect(firstEmails[0].html).not.toContain("<style")
            const contextPath = `/thread/${extractId(firstReply)}`
            const contextUrl = `https://forum.example.test${contextPath}`
            expect(firstEmails[0].text).toContain(contextUrl)
            expect(firstEmails[0].html).toContain(contextUrl)

            const firstNotifications = await recipient.fetch<NotificationPage>(
                "/api/profile/notifications?dismissed=false&pageSize=100",
            )
            expect(firstNotifications.items.some(item => item.context === firstReply)).toBe(false)

            const emailDisabledSettings = await saveNotifications({ inApp: true, email: false })
            expect(emailDisabledSettings.notifications).toEqual({ inApp: true, email: false })

            const emailDisabledReply = await sender.fetchRaw<Thread["id"]>(`/api/thread/${parentId}/reply`, {
                method: "POST",
                body: { content: emailDisabledMarker },
            })
            expectStatus(emailDisabledReply, 200, "reply while email notifications are disabled")
            const secondReply = emailDisabledReply._data!
            replyIds.push(secondReply)

            expect(await getQueuedEmails(emailDisabledMarker)).toHaveLength(0)
            const secondNotifications = await recipient.fetch<NotificationPage>(
                "/api/profile/notifications?dismissed=false&pageSize=100",
            )
            const secondNotification = secondNotifications.items.find(item => item.context === secondReply)
            expect(secondNotification?.message).toContain(`**${sender.user.name}** replied to you\n> ${emailDisabledMarker}`)
        }
        finally {
            const restoreResponse = await recipient.fetchRaw("/api/profile/settings/update", {
                method: "PUT",
                body: toUserSettingsUpdate(originalSettings),
            })
            expectStatus(restoreResponse, 200, "restore notification preferences")

            await admin.query(
                `DELETE scheduledEmail WHERE text CONTAINS "${emailEnabledMarker}" OR text CONTAINS "${emailDisabledMarker}";`,
            )
            for (const replyId of replyIds) {
                await admin.query(`DELETE notification WHERE context = ${replyId};`)
                await admin.query(`DELETE ${replyId};`)
            }
            if (parentId) await admin.query(`DELETE thread:${parentId};`)
        }
    })

    itWithSettings("does not notify users about their own activity", async ({ appSettings }) => {
        expectStatus(await appSettings.update({
            ...appSettings.original,
            threads: { ...appSettings.original.threads, enabled: true },
        }), 200, "enable threads for notification test")
        const originalSettings = await recipient.fetch<UserSettings>("/api/profile/settings")
        const suffix = uniqueTestId()
        const marker = `self_notification_${suffix}`
        let parentId: string | undefined
        const replyIds: string[] = []

        try {
            await saveNotifications({ inApp: true, email: true })

            const parentResponse = await recipient.fetchRaw<Thread["id"]>("/api/thread/add", {
                method: "POST",
                body: { content: `self notification test ${suffix}`, topics: [], images: [] },
            })
            expectStatus(parentResponse, 200, "create self-notification test thread")
            parentId = extractId(parentResponse._data!)

            const replyResponse = await recipient.fetchRaw<Thread["id"]>(`/api/thread/${parentId}/reply`, {
                method: "POST",
                body: { content: marker },
            })
            expectStatus(replyResponse, 200, "reply to own thread")
            const reply = replyResponse._data!
            replyIds.push(reply)

            expect(await getQueuedEmails(marker)).toHaveLength(0)
            const notifications = await recipient.fetch<NotificationPage>(
                "/api/profile/notifications?dismissed=false&pageSize=1000",
            )
            expect(notifications.items.some(item => item.context === reply)).toBe(false)
        }
        finally {
            const restoreResponse = await recipient.fetchRaw("/api/profile/settings/update", {
                method: "PUT",
                body: toUserSettingsUpdate(originalSettings),
            })
            expectStatus(restoreResponse, 200, "restore notification preferences")
            await admin.query(`DELETE scheduledEmail WHERE text CONTAINS "${marker}";`)
            for (const replyId of replyIds) {
                await admin.query(`DELETE notification WHERE context = ${replyId}; DELETE ${replyId};`)
            }
            if (parentId) await admin.query(`DELETE thread:${parentId};`)
        }
    })

    it("validates notification filters and scopes individual and bulk dismissal", async () => {
        const suffix = uniqueTestId()
        const messages = {
            oldestUnread: `notification_oldest_${suffix}`,
            viewed: `notification_viewed_${suffix}`,
            newestUnread: `notification_newest_${suffix}`,
        }
        const notificationIds: string[] = []
        const originalUnread = await admin.query<Array<Array<{ id: string }>>>(
            `SELECT id FROM notification WHERE recipient = ${recipient.user.id} AND viewed = false;`,
        )
        const originalUnreadIds = originalUnread[0]?.map(notification => notification.id) ?? []

        try {
            for (const path of [
                "/api/profile/notifications?pageSize=10",
                "/api/profile/notifications?dismissed=invalid&pageSize=10",
            ]) {
                expectStatus(await recipient.fetchRaw(path), 400, `invalid notification query ${path}`)
            }

            const defaultPage = await recipient.fetch<NotificationPage>("/api/profile/notifications?dismissed=false")
            expect(defaultPage.pageSize).toBe(20)
            const zeroSizePage = await recipient.fetch<NotificationPage>("/api/profile/notifications?dismissed=false&pageSize=0")
            expect(zeroSizePage.pageSize).toBe(1)
            const minimumPage = await recipient.fetch<NotificationPage>("/api/profile/notifications?dismissed=false&pageSize=-1")
            expect(minimumPage.pageSize).toBe(1)
            const unreadBefore = await recipient.fetch<NotificationPage>("/api/profile/notifications?dismissed=false&pageSize=1")
            const allBefore = await recipient.fetch<NotificationPage>("/api/profile/notifications?dismissed=true&pageSize=1")
            expect(unreadBefore.items).toHaveLength(Math.min(unreadBefore.pageSize, unreadBefore.total))
            expect(unreadBefore.pageSize).toBe(1)
            expect(allBefore.items).toHaveLength(Math.min(allBefore.pageSize, allBefore.total))
            const oldestUnread = await createNotification(recipient.user.id, messages.oldestUnread, false)
            const viewed = await createNotification(recipient.user.id, messages.viewed, true)
            const newestUnread = await createNotification(recipient.user.id, messages.newestUnread, false)
            notificationIds.push(oldestUnread.id, viewed.id, newestUnread.id)

            await admin.query(`
                UPDATE ${oldestUnread.id} SET time = time::now() + 1h;
                UPDATE ${viewed.id} SET time = time::now() + 2h;
                UPDATE ${newestUnread.id} SET time = time::now() + 3h;
            `)

            const unreadPage = await recipient.fetch<NotificationPage>(
                "/api/profile/notifications?dismissed=false&pageSize=1",
            )
            expect(unreadPage.items).toHaveLength(1)
            expect(unreadPage.pageSize).toBe(1)
            expect(unreadPage.total).toBe(unreadBefore.total + 2)

            const limited = await recipient.fetch<NotificationPage>(
                "/api/profile/notifications?dismissed=false&pageSize=1&offset=-1",
            )
            expect(limited.total).toBe(unreadBefore.total + 2)
            expect(limited.pageSize).toBe(1)
            expect(limited.offset).toBe(0)
            expect(limited.items).toHaveLength(1)
            expect(limited.items[0]?.message).toBe(messages.newestUnread)

            const unread = await recipient.fetch<NotificationPage>(
                "/api/profile/notifications?dismissed=false&pageSize=1000",
            )
            expect(unread.total).toBe(unreadBefore.total + 2)
            expect(unread.pageSize).toBe(50)
            expect(unread.items.filter(item => Object.values(messages).includes(item.message)).map(item => item.message))
                .toEqual([messages.newestUnread, messages.oldestUnread])

            const all = await recipient.fetch<NotificationPage>(
                "/api/profile/notifications?dismissed=true&pageSize=1000",
            )
            expect(all.total).toBe(allBefore.total + 3)
            expect(all.pageSize).toBe(50)
            expect(all.items.filter(item => Object.values(messages).includes(item.message)).map(item => item.message))
                .toEqual([messages.newestUnread, messages.viewed, messages.oldestUnread])

            const ownerDismiss = await recipient.fetchRaw<boolean>(
                `/api/profile/notifications/${extractId(oldestUnread.id)}/dismiss`,
                { method: "POST" },
            )
            expectStatus(ownerDismiss, 200, "owner single-dismiss stage")
            expect(ownerDismiss._data).toBe(true)

            const repeatedDismiss = await recipient.fetchRaw<boolean>(
                `/api/profile/notifications/${extractId(oldestUnread.id)}/dismiss`,
                { method: "POST" },
            )
            expectStatus(repeatedDismiss, 200, "repeated single-dismiss stage")
            expect(repeatedDismiss._data).toBe(true)

            const otherOwnerNotification = await createNotification(sender.user.id, `notification_other_${suffix}`, false)
            notificationIds.push(otherOwnerNotification.id)
            const deniedDismiss = await recipient.fetchRaw(
                `/api/profile/notifications/${extractId(otherOwnerNotification.id)}/dismiss`,
                { method: "POST" },
            )
            expectStatus(deniedDismiss, 404, "non-owner single-dismiss stage")

            const missingDismiss = await recipient.fetchRaw(
                `/api/profile/notifications/missing${suffix}/dismiss`,
                { method: "POST" },
            )
            expectStatus(missingDismiss, 404, "missing notification single-dismiss stage")

            const ownState = await admin.query<Array<Array<{ viewed: boolean }>>>(`SELECT viewed FROM ${oldestUnread.id};`)
            const otherState = await admin.query<Array<Array<{ viewed: boolean }>>>(`SELECT viewed FROM ${otherOwnerNotification.id};`)
            expect(ownState[0]?.[0]?.viewed).toBe(true)
            expect(otherState[0]?.[0]?.viewed).toBe(false)

            const bulkOwned = await createNotification(recipient.user.id, `notification_bulk_owned_${suffix}`, false)
            const bulkOther = await createNotification(sender.user.id, `notification_bulk_other_${suffix}`, false)
            notificationIds.push(bulkOwned.id, bulkOther.id)
            const bulkDismiss = await recipient.fetchRaw<boolean>("/api/profile/notifications/dismiss", { method: "POST" })
            expectStatus(bulkDismiss, 200, "bulk-dismiss stage")
            expect(bulkDismiss._data).toBe(true)

            const bulkOwnedState = await admin.query<Array<Array<{ viewed: boolean }>>>(`SELECT viewed FROM ${bulkOwned.id};`)
            const bulkOtherState = await admin.query<Array<Array<{ viewed: boolean }>>>(`SELECT viewed FROM ${bulkOther.id};`)
            expect(bulkOwnedState[0]?.[0]?.viewed).toBe(true)
            expect(bulkOtherState[0]?.[0]?.viewed).toBe(false)
        }
        finally {
            for (const id of notificationIds) await admin.query(`DELETE ${id};`)
            for (const id of originalUnreadIds) await admin.query(`UPDATE ${id} SET viewed = false;`)
        }
    })

    itWithSettings("uses the replied-to comment as context and honors in-app preferences", async ({ appSettings }) => {
        expectStatus(await appSettings.update({
            ...appSettings.original,
            threads: { ...appSettings.original.threads, enabled: true },
        }), 200, "enable threads for notification test")
        const originalSettings = await recipient.fetch<UserSettings>("/api/profile/settings")
        const suffix = uniqueTestId()
        const firstMarker = `comment_reply_email_${suffix}`
        const secondMarker = `comment_reply_in_app_${suffix}`
        let postId: string | undefined
        let targetThreadId: string | undefined
        const commentRecords: string[] = []
        const quoteRecords: string[] = []
        const quoteEmailMarker = `thread_quote_email_${suffix}`
        const quoteInAppMarker = `thread_quote_in_app_${suffix}`

        try {
            const postResponse = await sender.fetchRaw<Post["id"]>("/api/post/add", {
                method: "POST",
                body: {
                    title: `Notification comment target ${suffix}`,
                    content: "Comment notification preference test.",
                    topics: [],
                    images: [],
                },
            })
            expectStatus(postResponse, 200, "comment notification post stage")
            const postIdValue = postResponse._data!
            postId = extractId(postIdValue)

            const rootResponse = await recipient.fetchRaw<Comment["id"]>("/api/comment/add", {
                method: "POST",
                body: { context: postIdValue, replyTo: postIdValue, content: `Comment notification root ${suffix}` },
            })
            expectStatus(rootResponse, 200, "comment notification root stage")
            const root = rootResponse._data!
            commentRecords.push(root)

            const targetThreadResponse = await recipient.fetchRaw<Thread["id"]>("/api/thread/add", {
                method: "POST",
                body: { content: `Notification quote target ${suffix}`, topics: [], images: [] },
            })
            expectStatus(targetThreadResponse, 200, "notification quote target stage")
            targetThreadId = extractId(targetThreadResponse._data!)

            const emailOnlySettings = await saveNotifications({ inApp: false, email: true })
            expect(emailOnlySettings.notifications).toEqual({ inApp: false, email: true })
            const emailOnlyResponse = await sender.fetchRaw<Comment["id"]>("/api/comment/add", {
                method: "POST",
                body: { context: postIdValue, replyTo: root, content: firstMarker },
            })
            expectStatus(emailOnlyResponse, 200, "comment reply with email-only preference stage")
            const emailOnlyReply = emailOnlyResponse._data!
            commentRecords.push(emailOnlyReply)

            const emailOnlyQuoteResponse = await sender.fetchRaw<Thread["id"]>(`/api/thread/${targetThreadId}/quote`, {
                method: "POST",
                body: { content: quoteEmailMarker, topics: [] },
            })
            expectStatus(emailOnlyQuoteResponse, 200, "thread quote with email-only preference stage")
            const emailOnlyQuote = emailOnlyQuoteResponse._data!
            quoteRecords.push(emailOnlyQuote)

            expect(await getQueuedEmails(firstMarker)).toHaveLength(1)
            expect(await getQueuedEmails(quoteEmailMarker)).toHaveLength(1)
            const emailOnlyNotifications = await recipient.fetch<NotificationPage>(
                "/api/profile/notifications?dismissed=true&pageSize=1000",
            )
            expect(emailOnlyNotifications.items.some(item => item.context === emailOnlyReply)).toBe(false)
            expect(emailOnlyNotifications.items.some(item => item.context === emailOnlyQuote)).toBe(false)

            const inAppOnlySettings = await saveNotifications({ inApp: true, email: false })
            expect(inAppOnlySettings.notifications).toEqual({ inApp: true, email: false })
            const inAppOnlyResponse = await sender.fetchRaw<Comment["id"]>("/api/comment/add", {
                method: "POST",
                body: { context: postIdValue, replyTo: root, content: secondMarker },
            })
            expectStatus(inAppOnlyResponse, 200, "comment reply with in-app-only preference stage")
            const inAppOnlyReply = inAppOnlyResponse._data!
            commentRecords.push(inAppOnlyReply)

            const inAppOnlyQuoteResponse = await sender.fetchRaw<Thread["id"]>(`/api/thread/${targetThreadId}/quote`, {
                method: "POST",
                body: { content: quoteInAppMarker, topics: [] },
            })
            expectStatus(inAppOnlyQuoteResponse, 200, "thread quote with in-app-only preference stage")
            const inAppOnlyQuote = inAppOnlyQuoteResponse._data!
            quoteRecords.push(inAppOnlyQuote)

            expect(await getQueuedEmails(secondMarker)).toHaveLength(0)
            expect(await getQueuedEmails(quoteInAppMarker)).toHaveLength(0)
            const inAppNotifications = await recipient.fetch<NotificationPage>(
                "/api/profile/notifications?dismissed=false&pageSize=1000",
            )
            const notification = inAppNotifications.items.find(item => item.context === inAppOnlyReply)
            expect(notification?.message).toContain(secondMarker)
            const quoteNotification = inAppNotifications.items.find(item => item.context === inAppOnlyQuote)
            expect(quoteNotification?.message).toContain(quoteInAppMarker)

            const redirect = await recipient.fetchRaw(`/comment/${extractId(inAppOnlyReply)}`, { redirect: "manual" })
            expectStatus(redirect, 302, "comment notification destination stage")
            expect(redirect.headers.get("location")).toBe(`/post/${postId}#${encodeURIComponent(inAppOnlyReply)}`)
        }
        finally {
            const restoreResponse = await recipient.fetchRaw("/api/profile/settings/update", {
                method: "PUT",
                body: toUserSettingsUpdate(originalSettings),
            })
            expectStatus(restoreResponse, 200, "restore notification preferences")
            await admin.query(`
                DELETE scheduledEmail
                WHERE text CONTAINS "${firstMarker}"
                    OR text CONTAINS "${secondMarker}"
                    OR text CONTAINS "${quoteEmailMarker}"
                    OR text CONTAINS "${quoteInAppMarker}";
            `)
            for (const comment of commentRecords.reverse()) {
                await admin.query(`DELETE notification WHERE context = ${comment}; DELETE ${comment};`)
            }
            for (const quote of quoteRecords.reverse()) {
                await admin.query(`DELETE notification WHERE context = ${quote}; DELETE ${quote};`)
            }
            if (postId) {
                await admin.query(`DELETE notification WHERE context = post:${postId}; DELETE post:${postId};`)
            }
            if (targetThreadId) await admin.query(`DELETE thread:${targetThreadId};`)
        }
    })

    // it("logs notification persistence failures without rejecting callers", async () => {
    //     const error = new Error("Notification database unavailable")
    //     const consoleError = vi.spyOn(console, "error").mockImplementation(() => {})
    //     vi.stubGlobal("useRuntimeConfig", () => ({
    //         public: { baseUrl: "https://forum.example.test" },
    //     }))
    //     vi.stubGlobal("useStorage", () => ({
    //         getItem: async () => "<html>{{notification.message}}</html>",
    //     }))
    //     const calls = stubDatabaseQuery({
    //         execute: async () => {
    //             throw error
    //         },
    //     })

    //     try {
    //         const { NotificationManager } = await import("../../server/utils/repos/NotificationManager")
    //         await expect(NotificationManager.send({
    //             actor: "user:notification_failure_test_actor",
    //             recipient: recipient.user.id,
    //             context: "post:notification_failure_test",
    //             title: "Notification failure test",
    //             message: "Notification failure test",
    //         })).resolves.toBeUndefined()

    //         expect(calls).toHaveLength(1)
    //         expect(consoleError).toHaveBeenCalledWith("Failed to create or queue notification.", {
    //             recipient: recipient.user.id,
    //             context: "post:notification_failure_test",
    //             error,
    //         })
    //     }
    //     finally {
    //         consoleError.mockRestore()
    //     }
    // })
})
