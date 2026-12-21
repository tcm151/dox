import { describe, expect, it } from "vitest"
import type { Comment, Draft, Post, Profile, Recording, Thread, User } from "../../shared/types"
import { extractId } from "../../shared/utils/records"
import { expectStatus, fetch, grabExampleServer, grabUser, testAdminCredentials, uniqueTestIp } from "../utils/test-server"
import { uniqueTestId } from "../utils/test-data"

const admin = await grabUser("admin")
const otherUser = (await grabExampleServer("default")).users.commentAuthor
const accountPassword = "AccountDeletionTest-password"

async function createAccount() {
    const username = `Delete${uniqueTestId(16)}`
    const email = `${username.toLowerCase()}@example.invalid`
    const registerResponse = await fetch("/api/user/register", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": uniqueTestIp() },
        body: JSON.stringify({ username, email, password: accountPassword }),
    })
    expectStatus(registerResponse, 200, "account registration stage")
    const accessToken = await registerResponse.text()

    const profileResponse = await fetch("/api/profile/authenticate", {
        headers: { Authorization: accessToken },
    })
    expectStatus(profileResponse, 200, "account authentication stage")
    const user = await profileResponse.json() as Profile
    return { accessToken, user, username }
}

async function getAccountRecordId(user: Pick<User, "id">) {
    const accounts = await admin.query<Array<Array<{ id: string }>>>(
        `SELECT id FROM account WHERE user = ${user.id};`,
    )
    const accountId = accounts[0]?.[0]?.id
    if (!accountId) throw new Error(`No account record found for ${user.id}.`)
    return accountId
}

async function createConfirmationRecord(id: string, accountId: string, fields = "") {
    await admin.query(`CREATE ONLY ${id} SET account = ${accountId}${fields};`)
}

function accountFetch(accessToken: string, url: string, body?: unknown) {
    return fetch(url, {
        method: body === undefined ? "GET" : "POST",
        headers: {
            Authorization: accessToken,
            ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
}

function confirmAccount(accessToken: string, id: unknown, clientIp = uniqueTestIp()) {
    return fetch("/api/profile/confirm", {
        method: "POST",
        headers: {
            Authorization: accessToken,
            "Content-Type": "application/json",
            "X-Forwarded-For": clientIp,
        },
        body: JSON.stringify({ id }),
    })
}

function sendConfirmation(accessToken: string, clientIp = uniqueTestIp()) {
    return fetch("/api/profile/confirm/send", {
        method: "POST",
        headers: {
            Authorization: accessToken,
            "X-Forwarded-For": clientIp,
        },
    })
}

async function createPost(accessToken: string, title: string, content: string) {
    const response = await accountFetch(accessToken, "/api/post/add", { title, content, topics: [], images: [] })
    expectStatus(response, 200, "post creation stage")
    const id = await response.text()
    expect(id).toMatch(/^post:/)
    const detailResponse = await accountFetch(accessToken, `/api/post/${extractId(id)}`)
    expectStatus(detailResponse, 200, "created post detail stage")
    return await detailResponse.json() as Post
}

async function cleanupTestData(
    user: Pick<User, "id">,
    accessToken: string,
    postIds: string[],
    threadIds: string[],
    commentIds: string[] = [],
) {
    const notificationContexts = [...postIds, ...threadIds, ...commentIds]
    const statements = [
        ...(notificationContexts.length ? [`DELETE notification WHERE context IN [${notificationContexts.join(", ")}];`] : []),
        `DELETE comment WHERE user = ${user.id}${postIds.length ? ` OR context IN [${postIds.join(", ")}]` : ""};`,
        ...threadIds.slice(1).map(id => `DELETE ${id};`),
        ...threadIds.slice(0, 1).map(id => `DELETE ${id};`),
        ...(postIds.length ? [`DELETE post WHERE id IN [${postIds.join(", ")}];`] : []),
        `DELETE session WHERE id = ${accessToken};`,
        `DELETE account WHERE user = ${user.id};`,
        `DELETE userSettings WHERE user = ${user.id};`,
        `DELETE ${user.id};`,
    ]
    await admin.query(statements.join("\n"))
}

async function cleanupConfirmationAccount(account: { accessToken: string, user: Pick<User, "id"> }) {
    const accountId = await getAccountRecordId(account.user)
    await admin.query(`DELETE accountConfirmation WHERE account = ${accountId};`)
    await cleanupTestData(account.user, account.accessToken, [], [])
}

describe("profile validation", () => {
    it("reports whether another user has the requested username", async () => {
        const account = await createAccount()

        try {
            const takenResponse = await accountFetch(account.accessToken, "/api/profile/username-taken", {
                username: otherUser.user.name,
            })
            expectStatus(takenResponse, 200)
            expect(await takenResponse.json()).toBe(true)

            const availableResponse = await accountFetch(account.accessToken, "/api/profile/username-taken", {
                username: `${account.username}Available`,
            })
            expectStatus(availableResponse, 200)
            expect(await availableResponse.json()).toBe(false)

            const ownUsernameResponse = await accountFetch(account.accessToken, "/api/profile/username-taken", {
                username: account.username,
            })
            expectStatus(ownUsernameResponse, 200)
            expect(await ownUsernameResponse.json()).toBe(false)
        }
        finally {
            await cleanupTestData(account.user, account.accessToken, [], [])
        }
    })

    it("rejects invalid profile usernames before updating the profile", async () => {
        const account = await createAccount()

        try {
            for (const name of ["ab", "invalid name", 42]) {
                const response = await accountFetch(account.accessToken, "/api/profile/update", {
                    name,
                    link: "https://profile-update.example",
                    description: "Invalid username test",
                })
                expectStatus(response, 400, "profile username validation stage")
                expect(JSON.stringify(await response.json())).toContain("name: Invalid user.name")
            }

            const profileResponse = await fetch("/api/profile/authenticate", {
                headers: { Authorization: account.accessToken },
            })
            expectStatus(profileResponse, 200, "profile remains unchanged stage")
            expect((await profileResponse.json() as Profile).name).toBe(account.user.name)
        }
        finally {
            await cleanupTestData(account.user, account.accessToken, [], [])
        }
    })

    it("accepts omitted and empty profile fields and rejects invalid or unknown fields", async () => {
        const account = await createAccount()

        try {
            const omittedFields = await accountFetch(account.accessToken, "/api/profile/update", {
                name: account.username,
            })
            expectStatus(omittedFields, 200, "omitted profile fields stage")

            const emptyFields = await accountFetch(account.accessToken, "/api/profile/update", {
                name: account.username,
                link: "",
                description: "",
            })
            expectStatus(emptyFields, 200, "empty profile fields stage")

            for (const [field, value] of [["link", null], ["link", 42], ["description", null], ["description", []]] as const) {
                const response = await accountFetch(account.accessToken, "/api/profile/update", {
                    name: account.username,
                    [field]: value,
                })
                expectStatus(response, 400, `${field} type validation stage`)
                expect(JSON.stringify(await response.json())).toContain(`${field}: must be a string`)
            }

            const unknownField = await accountFetch(account.accessToken, "/api/profile/update", {
                id: account.user.id,
                name: account.username,
                description: "This description should not be saved.",
            })
            expectStatus(unknownField, 400)
            expect(await unknownField.json()).toMatchObject({ message: "id: is not an allowed field" })

            const profileResponse = await fetch("/api/profile/authenticate", {
                headers: { Authorization: account.accessToken },
            })
            expectStatus(profileResponse, 200, "profile remains unchanged stage")
            expect(await profileResponse.json()).toMatchObject({
                name: account.username,
                link: "",
                description: "",
            })
        }
        finally {
            await cleanupTestData(account.user, account.accessToken, [], [])
        }
    })

    it("enforces the profile description limit without changing the saved description on rejection", async () => {
        const account = await createAccount()
        const description = `${"x".repeat(252)}\n\u{1F642}x`

        try {
            const accepted = await accountFetch(account.accessToken, "/api/profile/update", {
                name: account.username,
                description,
            })
            expectStatus(accepted, 200, "accept a description at 256 UTF-16 code units")

            const rejected = await accountFetch(account.accessToken, "/api/profile/update", {
                name: account.username,
                description: `${description}x`,
            })
            expectStatus(rejected, 400, "reject a description one UTF-16 code unit over the limit")
            expect(JSON.stringify(await rejected.json())).toContain("description: must be no more than 256 characters")

            const profileResponse = await fetch("/api/profile/authenticate", {
                headers: { Authorization: account.accessToken },
            })
            expectStatus(profileResponse, 200)
            expect(await profileResponse.json()).toMatchObject({ description })
        }
        finally {
            await cleanupTestData(account.user, account.accessToken, [], [])
        }
    })
})

describe("account confirmation workflows", () => {
    it("limits concurrent confirmation sends and retains the token after SMTP failure", async () => {
        const account = await createAccount()
        const accountId = await getAccountRecordId(account.user)

        try {
            const clientIp = uniqueTestIp()
            const responses = await Promise.all([
                sendConfirmation(account.accessToken, clientIp),
                sendConfirmation(account.accessToken, clientIp),
            ])
            expect(responses.map(response => response.status).sort()).toEqual([429, 503])

            const deliveryFailure = responses.find(response => response.status === 503)
            expect(deliveryFailure?.headers.get("Retry-After")).toMatch(/^\d+$/)

            const confirmations = await admin.query<Array<Array<{ id: string, used: boolean }>>>(
                `SELECT id, used FROM accountConfirmation WHERE account = ${accountId};`,
            )
            expect(confirmations[0]).toHaveLength(1)
            expect(confirmations[0]?.[0]?.used).toBe(false)

            const retry = await sendConfirmation(account.accessToken)
            expectStatus(retry, 429)
            expect(retry.headers.get("Retry-After")).toMatch(/^\d+$/)

            const unchanged = await admin.query<Array<Array<{ id: string }>>>(
                `SELECT id FROM accountConfirmation WHERE account = ${accountId};`,
            )
            expect(unchanged[0]).toEqual(confirmations[0]?.map(({ id }) => ({ id })))
        }
        finally {
            await cleanupConfirmationAccount(account)
        }
    })

    it("does not send confirmation mail for an already-confirmed account", async () => {
        const account = await createAccount()
        const accountId = await getAccountRecordId(account.user)
        const confirmationId = `accountConfirmation:alreadyConfirmed${uniqueTestId(12)}`

        try {
            await createConfirmationRecord(confirmationId, accountId)
            expectStatus(await confirmAccount(account.accessToken, confirmationId), 200)

            expectStatus(await sendConfirmation(account.accessToken), 409)
            const confirmations = await admin.query<Array<Array<{ id: string, used: boolean }>>>(
                `SELECT id, used FROM accountConfirmation WHERE account = ${accountId};`,
            )
            expect(confirmations[0]).toEqual([{ id: confirmationId, used: true }])
        }
        finally {
            await cleanupConfirmationAccount(account)
        }
    })

    it("limits confirmation sends by trusted client address", async () => {
        const accounts: Array<Awaited<ReturnType<typeof createAccount>>> = []

        try {
            for (let index = 0; index < 6; index++) {
                accounts.push(await createAccount())
            }

            const clientIp = uniqueTestIp()
            for (const account of accounts.slice(0, 5)) {
                expectStatus(await sendConfirmation(account.accessToken, clientIp), 503)
            }

            const limitedAccount = accounts[5]
            if (!limitedAccount) throw new Error("Expected six confirmation test accounts.")
            expectStatus(await sendConfirmation(limitedAccount.accessToken, clientIp), 429)
            expectStatus(await sendConfirmation(limitedAccount.accessToken, uniqueTestIp()), 503)
        }
        finally {
            for (const account of accounts) {
                await cleanupConfirmationAccount(account)
            }
        }
    })

    it("rejects invalid account confirmation records without confirming an account", async () => {
        const account = await createAccount()
        const accountId = await getAccountRecordId(account.user)
        const suffix = uniqueTestId(12)
        const expiredId = `accountConfirmation:expired${suffix}`
        const usedId = `accountConfirmation:used${suffix}`
        const missingAccountId = `accountConfirmation:missingAccount${suffix}`
        const confirmationIds = [expiredId, usedId, missingAccountId]

        try {
            expect(account.accessToken).toMatch(/^session:/)
            expectStatus(await confirmAccount(account.accessToken, account.accessToken), 400)
            expectStatus(await confirmAccount(account.accessToken, "invalid"), 400)
            expectStatus(await confirmAccount(account.accessToken, 42), 400)
            expectStatus(await confirmAccount(account.accessToken, `accountConfirmation:missing${suffix}`), 400)

            await createConfirmationRecord(expiredId, accountId, ", time = time::now() - 16m")
            expectStatus(await confirmAccount(account.accessToken, expiredId), 410)

            await createConfirmationRecord(usedId, accountId, ", used = true")
            expectStatus(await confirmAccount(account.accessToken, usedId), 409)

            const profileResponse = await accountFetch(account.accessToken, "/api/profile/authenticate")
            expectStatus(profileResponse, 200)
            const profile = await profileResponse.json() as Profile
            expect(profile.traits).not.toContain("confirmed")

            const uploadResponse = await fetch("/api/image/upload", {
                method: "POST",
                headers: { Authorization: account.accessToken, "X-Forwarded-For": uniqueTestIp() },
                body: new FormData(),
            })
            expectStatus(uploadResponse, 403)

            await createConfirmationRecord(missingAccountId, accountId)
            await admin.query(`DELETE ONLY ${accountId};`)
            expectStatus(await confirmAccount(account.accessToken, missingAccountId), 400)
        }
        finally {
            await admin.query(confirmationIds.map(id => `DELETE ${id};`).join("\n"))
            await cleanupTestData(account.user, account.accessToken, [], [])
        }
    })

    it("confirms the linked account once under concurrent redemption", async () => {
        const account = await createAccount()
        const accountId = await getAccountRecordId(account.user)
        const confirmationId = `accountConfirmation:concurrent${uniqueTestId(12)}`

        try {
            await createConfirmationRecord(confirmationId, accountId)

            const clientIp = uniqueTestIp()
            const responses = await Promise.all([
                confirmAccount(account.accessToken, confirmationId, clientIp),
                confirmAccount(account.accessToken, confirmationId, clientIp),
            ])
            expect(responses.map(response => response.status).sort()).toEqual([200, 409])

            const profileResponse = await accountFetch(account.accessToken, "/api/profile/authenticate")
            expectStatus(profileResponse, 200)
            const profile = await profileResponse.json() as Profile
            expect(profile.traits).toContain("confirmed")

            const confirmation = await admin.query<Array<Array<{ used: boolean }>>>(
                `SELECT used FROM ${confirmationId};`,
            )
            expect(confirmation[0]?.[0]?.used).toBe(true)
            expectStatus(await confirmAccount(account.accessToken, confirmationId), 409)
        }
        finally {
            await admin.query(`DELETE ${confirmationId};`)
            await cleanupTestData(account.user, account.accessToken, [], [])
        }
    })
})

describe("password reset request validation", () => {
    it.each([
        [42, "id: must be a string"],
        ["   ", "id: must be at least 1 character after trimming"],
    ])("rejects invalid reset identifier %j", async (id, message) => {
        const response = await fetch("/api/profile/password/reset", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Forwarded-For": uniqueTestIp() },
            body: JSON.stringify({ id }),
        })

        expectStatus(response, 400)
        expect(await response.json()).toMatchObject({ message })
    })

    it.each([
        ["/api/profile/password/reset/email", { id: "passwordReset:token" }],
        ["/api/profile/password/confirm", { id: "passwordReset:token", email: "user@example.com", password: "test-password" }],
    ] as const)("%s requires a bare reset token ID", async (path, body) => {
        const response = await fetch(path, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Forwarded-For": uniqueTestIp() },
            body: JSON.stringify(body),
        })

        expectStatus(response, 400)
        expect(await response.json()).toMatchObject({ message: "id: must be a valid reset token" })
    })
})

describe("account deletion", () => {
    it.each([
        { action: "delete", url: "/api/profile/account/delete" },
        { action: "wipe", url: "/api/profile/account/wipe" },
    ])("blocks account $action while a payment dispute needs review", async ({ url }) => {
        const account = await createAccount()
        const checkoutId = `checkout:deleteGuard${uniqueTestId(12)}`
        const adjustmentId = `paymentAdjustment:deleteGuard${uniqueTestId(12)}`

        try {
            await admin.query(`
                CREATE ONLY ${checkoutId} SET
                    user = ${account.user.id},
                    provider = {},
                    mode = "payment",
                    items = [{
                        name: "Deletion guard test",
                        price: 1024,
                        quantity: 1,
                        type: "tokens",
                        fulfillment: { tokens: 1024 },
                        status: "fulfilled"
                    }],
                    status = "complete",
                    currency = "usd",
                    completedAt = time::now();
                CREATE ONLY ${adjustmentId} SET
                    kind = "provider_adjustment",
                    target = ${checkoutId},
                    events = [],
                    status = "review",
                    reason = "dispute";
            `)

            const response = await accountFetch(account.accessToken, url, {
                password: accountPassword,
                confirmation: account.username,
            })
            expectStatus(response, 409, "unresolved payment dispute stage")
            expect(await response.text()).toContain("Resolve all pending payment activity")

            const checkout = await admin.query<Array<{ user: string }>>(
                `SELECT user FROM ONLY ${checkoutId};`,
            )
            const adjustment = await admin.query<Array<{ status: string, reason: string }>>(
                `SELECT status, reason FROM ONLY ${adjustmentId};`,
            )
            const user = await admin.query<Array<{ id: string }>>(
                `SELECT id FROM ONLY ${account.user.id};`,
            )
            expect(checkout[0]?.user).toBe(account.user.id)
            expect(adjustment[0]).toMatchObject({ status: "review", reason: "dispute" })
            expect(user[0]?.id).toBe(account.user.id)
        }
        finally {
            await admin.query(`
                DELETE paymentHistory WHERE target = ${checkoutId};
                DELETE paymentAdjustment WHERE id = ${adjustmentId};
                DELETE ${checkoutId};
            `)
            await cleanupTestData(account.user, account.accessToken, [], [])
        }
    })

    it.each([
        { action: "delete", url: "/api/profile/account/delete", checkoutStatus: "open", itemStatus: "pending" },
        { action: "wipe", url: "/api/profile/account/wipe", checkoutStatus: "complete", itemStatus: "pending" },
    ])("blocks account $action while token checkout activity is unresolved", async ({ url, checkoutStatus, itemStatus }) => {
        const account = await createAccount()
        const checkoutId = `checkout:pendingTokens${uniqueTestId(12)}`

        try {
            await admin.query(`
                CREATE ONLY ${checkoutId} SET
                    user = ${account.user.id},
                    provider = {},
                    mode = "payment",
                    items = [{
                        name: "Pending token test",
                        price: 1024,
                        quantity: 1,
                        type: "tokens",
                        fulfillment: { tokens: 1024 },
                        status: "${itemStatus}"
                    }],
                    status = "${checkoutStatus}",
                    currency = "usd",
                    completedAt = time::now();
            `)

            const response = await accountFetch(account.accessToken, url, {
                password: accountPassword,
                confirmation: account.username,
            })
            expectStatus(response, 409, "unresolved checkout payment activity stage")
            expect(await response.text()).toContain("Resolve all pending payment activity")

            const checkout = await admin.query<Array<{ user: string, status: string }>>(
                `SELECT user, status FROM ONLY ${checkoutId};`,
            )
            const user = await admin.query<Array<{ id: string }>>(
                `SELECT id FROM ONLY ${account.user.id};`,
            )
            expect(checkout[0]).toMatchObject({ user: account.user.id, status: checkoutStatus })
            expect(user[0]?.id).toBe(account.user.id)
        }
        finally {
            await admin.query(`DELETE ${checkoutId};`)
            await cleanupTestData(account.user, account.accessToken, [], [])
        }
    })

    it.each([
        { action: "delete", url: "/api/profile/account/delete" },
        { action: "wipe", url: "/api/profile/account/wipe" },
    ])("retains resolved payment history after account $action", async ({ url }) => {
        const account = await createAccount()
        const checkoutId = `checkout:resolvedHistory${uniqueTestId(12)}`
        const adjustmentId = `paymentAdjustment:resolvedHistory${uniqueTestId(12)}`
        const historyId = `paymentHistory:resolvedHistory${uniqueTestId(12)}`

        try {
            await admin.query(`
                CREATE ONLY ${checkoutId} SET
                    user = ${account.user.id},
                    provider = {},
                    mode = "payment",
                    items = [{
                        name: "Resolved history test",
                        price: 1024,
                        quantity: 1,
                        type: "tokens",
                        fulfillment: { tokens: 1024 },
                        status: "fulfilled"
                    }],
                    status = "complete",
                    currency = "usd",
                    completedAt = time::now();
                CREATE ONLY ${adjustmentId} SET
                    kind = "provider_adjustment",
                    target = ${checkoutId},
                    events = [],
                    status = "resolved",
                    reason = "dispute",
                    resolution = "admin_no_debit",
                    resolvedBy = ${account.user.id},
                    resolvedAt = time::now();
                CREATE ONLY ${historyId} SET
                    actor = ${account.user.id},
                    target = ${checkoutId},
                    action = "provider_adjustment.resolved";
            `)

            const response = await accountFetch(account.accessToken, url, {
                password: accountPassword,
                confirmation: account.username,
            })
            expectStatus(response, 204, "resolved payment history account removal stage")

            const checkout = await admin.query<Array<{ user: string }>>(
                `SELECT user FROM ONLY ${checkoutId};`,
            )
            const adjustment = await admin.query<Array<{ status: string, target: string, resolvedBy?: string }>>(
                `SELECT status, target, resolvedBy FROM ONLY ${adjustmentId};`,
            )
            const history = await admin.query<Array<{ actor?: string, target: string, action: string }>>(
                `SELECT actor, target, action FROM ONLY ${historyId};`,
            )
            expect(checkout[0]?.user).toBe("user:deleted")
            expect(adjustment[0]).toMatchObject({ status: "resolved", target: checkoutId })
            expect(adjustment[0]?.resolvedBy).toBeUndefined()
            expect(history[0]).toMatchObject({
                target: checkoutId,
                action: "provider_adjustment.resolved",
            })
            expect(history[0]?.actor).toBeUndefined()
        }
        finally {
            await admin.query(`
                DELETE ${historyId};
                DELETE ${adjustmentId};
                DELETE ${checkoutId};
            `)
            await cleanupTestData(account.user, account.accessToken, [], [])
        }
    })

    it("deletes an account while retaining anonymized published content and vote history", async () => {
        const account = await createAccount()
        const post = await createPost(account.accessToken, `Retained ${uniqueTestId()}`, "Historical content stays.")
        const postId = extractId(post.id)!

        try {
            const rejected = await accountFetch(account.accessToken, "/api/profile/account/delete", {
                password: "incorrect-password",
                confirmation: account.username,
            })
            expectStatus(rejected, 403, "incorrect password stage")

            const retained = await accountFetch(account.accessToken, "/api/profile/account/delete", {
                password: accountPassword,
                confirmation: account.username,
            })
            expectStatus(retained, 204)

            const records = await admin.query<Array<Array<Pick<Post, "id" | "user" | "title" | "content" | "votes">>>>(
                `SELECT id, user, title, content, votes FROM post:${postId};`,
            )
            expect(records[0]?.[0]).toMatchObject({
                id: post.id,
                user: "user:deleted",
                title: post.title,
                content: post.content,
            })
            expect(records[0]?.[0]?.votes.positive).toContain(account.user.id)

            const removedUser = await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM user WHERE id = ${account.user.id};`)
            const removedAccount = await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM account WHERE user = ${account.user.id};`)
            const removedSession = await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM session WHERE id = ${account.accessToken};`)
            expect(removedUser[0]).toEqual([])
            expect(removedAccount[0]).toEqual([])
            expect(removedSession[0]).toEqual([])
        }
        finally {
            await cleanupTestData(account.user, account.accessToken, [post.id], [])
        }
    })

    it("wipes interacted submissions and permanently deletes unreferenced submissions", async () => {
        const account = await createAccount()
        const marker = uniqueTestId()
        const retainedPost = await createPost(account.accessToken, `Interacted ${marker}`, "Remove this text.")
        const unreferencedPost = await createPost(account.accessToken, `Unreferenced ${marker}`, "Remove this record.")
        const otherPostResponse = await otherUser.fetchRaw<Post["id"]>("/api/post/add", {
            method: "POST",
            body: { title: `Other user ${marker}`, content: "Comment target.", topics: [], images: [] },
        })
        expectStatus(otherPostResponse, 200, "other user's post creation stage")
        const otherPost = { id: otherPostResponse._data! }

        const commentResponse = await otherUser.fetchRaw<Comment["id"]>("/api/comment/add", {
            method: "POST",
            body: {
                context: retainedPost.id,
                replyTo: retainedPost.id,
                content: `Keep this comment ${marker}.`,
            },
        })
        expectStatus(commentResponse, 200, "other user's comment stage")
        const otherCommentId = commentResponse._data!

        const retainedThreadId = `thread:accountDeletion${marker}`
        const quoteId = `thread:accountQuote${marker}`
        const recordingId = `recording:accountWipe${marker}`
        const audioId = `media:accountWipe${marker}`
        const recordingCommentId = `comment:accountWipe${marker}`
        const recordingTopic = `topic:accountWipe${marker}`
        await admin.query(`
            CREATE ONLY ${retainedThreadId} SET
                user = ${account.user.id},
                content = ${JSON.stringify(`Remove this thread text ${marker}.`)},
                topics = [],
                images = [];
            CREATE ONLY ${quoteId} SET
                user = ${otherUser.user.id},
                content = ${JSON.stringify(`A quote ${marker}`)},
                quote = ${retainedThreadId};
        `)

        try {
            await admin.query(`
                CREATE ONLY ${audioId} SET user = ${account.user.id}, category = "audio", type = "mp3",
                    origin = "https://example.invalid", tokens = 0;
                CREATE ONLY ${recordingId} SET user = ${account.user.id}, title = "Wiped recording",
                    media = ${audioId}, topics = [${recordingTopic}];
                CREATE ONLY ${recordingCommentId} SET user = ${otherUser.user.id}, context = ${recordingId},
                    replyTo = ${recordingId}, content = "Keep this recording comment.";
            `)
            const deletion = await accountFetch(account.accessToken, "/api/profile/account/wipe", {
                password: accountPassword,
                confirmation: account.username,
            })
            expectStatus(deletion, 204)

            const keptPost = await admin.query<Array<Array<Pick<Post, "user" | "title" | "content" | "status" | "images" | "votes">>>>(
                `SELECT user, title, content, status, images, votes FROM post:${extractId(retainedPost.id)};`,
            )
            expect(keptPost[0]?.[0]).toMatchObject({
                user: "user:deleted",
                title: "[deleted]",
                content: "[deleted]",
                status: "deleted",
                images: [],
            })
            expect(keptPost[0]?.[0]?.votes.positive).toContain(account.user.id)

            const missingPost = await admin.query<Array<Array<string>>>(`SELECT VALUE id FROM post:${extractId(unreferencedPost.id)};`)
            expect(missingPost[0]).toEqual([])

            const keptComment = await admin.query<Array<Array<Pick<Comment, "id" | "content" | "user">>>>(
                `SELECT id, content, user FROM comment:${extractId(otherCommentId)};`,
            )
            expect(keptComment[0]?.[0]).toMatchObject({
                id: otherCommentId,
                content: `Keep this comment ${marker}.`,
                user: otherUser.user.id,
            })

            const keptThread = await admin.query<Array<Array<Pick<Thread, "user" | "content" | "status">>>>(
                `SELECT user, content, status FROM thread:${extractId(retainedThreadId)};`,
            )
            expect(keptThread[0]?.[0]).toMatchObject({
                user: "user:deleted",
                content: "[deleted]",
                status: "deleted",
            })
            const keptQuote = await admin.query<Array<Array<Pick<Thread, "id" | "content" | "quote">>>>(
                `SELECT id, content, quote FROM thread:${extractId(quoteId)};`,
            )
            expect(keptQuote[0]?.[0]).toMatchObject({
                id: quoteId,
                content: `A quote ${marker}`,
                quote: retainedThreadId,
            })

            const [recordings] = await admin.query<Pick<Recording, "user" | "title" | "status" | "topics">[][]>(
                `SELECT user, title, status, topics FROM ${recordingId};`,
            )
            expect(recordings).toEqual([{ user: "user:deleted", title: "[deleted]", status: "deleted", topics: [] }])
            const [recordingComments, audio] = await admin.query<string[][]>(`
                SELECT VALUE id FROM comment WHERE context = ${recordingId};
                SELECT VALUE id FROM media WHERE id = ${audioId};
            `)
            expect(recordingComments).toEqual([recordingCommentId])
            expect(audio).toEqual([])
        }
        finally {
            await admin.query(`
                DELETE ${recordingCommentId};
                DELETE ${recordingId};
                DELETE ${recordingTopic};
                DELETE ${audioId};
                DELETE mediaTrash:accountWipe${marker};
            `)
            await cleanupTestData(
                account.user,
                account.accessToken,
                [retainedPost.id, unreferencedPost.id, otherPost.id],
                [retainedThreadId, quoteId],
                [otherCommentId],
            )
        }
    })
})

it("reuses the admin session saved during sequential setup", async () => {
    const admin = await grabUser("admin")
    const user = await admin.fetch<Profile>("/api/profile/authenticate")
    expect(user.id).toBe(admin.user.id)
    expect(user.name).toBe(admin.user.name)
})

it("groups followed and moderated topics only in the authenticated profile", async () => {
    const { accessToken, user } = await createAccount()
    const followed = `topic:followed${user.name}`
    const moderated = `topic:moderated${user.name}`
    try {
        await admin.query(`
            CREATE ONLY ${followed};
            CREATE ONLY ${moderated} SET moderators = [${user.id}];
            UPDATE ${user.id} SET topics = [${followed}], roles = ["moderator"];
        `)
        const profile = await accountFetch(accessToken, "/api/profile", {})
        expectStatus(profile, 200)
        expect((await profile.json() as Profile).topics).toEqual({ following: [followed], moderates: [moderated] })

        const publicProfile = await accountFetch(accessToken, `/api/user/${extractId(user.id)}`)
        expectStatus(publicProfile, 200)
        expect((await publicProfile.json() as User).topics).toEqual([followed])

        await admin.query(`UPDATE ${moderated} SET moderators = [];`)
        const refreshed = await accountFetch(accessToken, "/api/profile", {})
        expectStatus(refreshed, 200)
        expect((await refreshed.json() as Profile).topics).toEqual({ following: [followed], moderates: [] })
    }
    finally {
        await cleanupTestData(user, accessToken, [], [])
        await admin.query(`DELETE ${followed}; DELETE ${moderated};`)
    }
})

it("rejects a session token after logout", async () => {
    const loginResponse = await fetch("/api/profile/login", {
        headers: {
            Authorization: btoa(`${testAdminCredentials.name}:${testAdminCredentials.password}`),
        },
    })
    expectStatus(loginResponse, 200)
    expect(loginResponse.headers.get("set-cookie")).toMatch(/cf_session=.*;\s*HttpOnly/i)
    const login = await loginResponse.json() as { tokens: { access: string } }
    const accessToken = login.tokens.access

    const authenticatedResponse = await fetch("/api/profile/authenticate", {
        headers: { Authorization: accessToken },
    })
    expectStatus(authenticatedResponse, 200)

    const logoutResponse = await fetch("/api/profile/logout", {
        method: "POST",
        headers: {
            Authorization: accessToken,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ clear: true }),
    })
    expectStatus(logoutResponse, 204, await logoutResponse.clone().text())

    const staleProfileResponse = await fetch("/api/profile/authenticate", {
        headers: { Authorization: accessToken },
    })
    expectStatus(staleProfileResponse, 401)

    const staleProtectedResponse = await fetch("/api/user/missing/save", {
        method: "POST",
        headers: { Authorization: accessToken },
    })
    expectStatus(staleProtectedResponse, 401)
})

it("lists users and returns the configured admin", async () => {
    const response = await fetch("/api/user")
    expectStatus(response, 200)

    const users = await response.json() as Array<{ name: string; roles: string[] }>
    const admin = users.find(user => user.name === testAdminCredentials.name)
    expect(admin).toBeDefined()
    expect(admin?.roles).toEqual(expect.arrayContaining(["admin", "moderator", "developer"]))
})

it("updates drafts and allows owners to delete them while rejecting other users", async () => {
    const account = await createAccount()

    try {
        const created = await accountFetch(account.accessToken, "/api/profile/drafts/add", {
            title: `Draft deletion ${uniqueTestId()}`,
            content: "Draft deletion regression test.",
            topics: [],
        })
        expectStatus(created, 200, "draft creation stage")
        const draft = await created.json() as Draft
        const draftId = extractId(draft.id)
        if (!draftId) throw new Error("Expected a record ID for the created draft.")

        const updatedTitle = `Updated draft ${uniqueTestId()}`
        const updatedContent = "Updated draft content."
        const updated = await accountFetch(account.accessToken, `/api/profile/drafts/${draftId}/update`, {
            title: updatedTitle,
            content: updatedContent,
            tags: ["spoiler"],
            topics: [],
        })
        expectStatus(updated, 200, "draft update stage")
        expect(await updated.json() as Draft).toMatchObject({
            title: updatedTitle,
            content: updatedContent,
            tags: ["spoiler"],
            topics: [],
        })

        const deleteUrl = `/api/profile/drafts/${draftId}/delete`
        expectStatus(await accountFetch(otherUser.accessToken, deleteUrl, {}), 403, "other-user deletion stage")

        const beforeDelete = await accountFetch(account.accessToken, "/api/profile/drafts")
        expectStatus(beforeDelete, 200, "draft list before owner deletion")
        const drafts = await beforeDelete.json() as Draft[]
        expect(drafts.find(item => extractId(item.id) === draftId)).toMatchObject({
            title: updatedTitle,
            content: updatedContent,
            tags: ["spoiler"],
        })

        expectStatus(await accountFetch(account.accessToken, deleteUrl, {}), 200, "owner deletion stage")

        const afterDelete = await accountFetch(account.accessToken, "/api/profile/drafts")
        expectStatus(afterDelete, 200, "draft list after owner deletion")
        expect((await afterDelete.json() as Draft[]).some(item => extractId(item.id) === draftId)).toBe(false)
    }
    finally {
        await admin.query(`DELETE draft WHERE user = ${account.user.id};`)
        await cleanupTestData(account.user, account.accessToken, [], [])
    }
})
