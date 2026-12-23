import { expect } from "vitest"
import { readFile } from "node:fs/promises"
import type { Account, Content, Image, Notification, Page, Post, Publication, Role } from "../../shared/types"
import type { AlertPreview, PostPreview, PublicationDetails } from "../../shared/types/previews"
import type { PublicationAnalytics } from "../../shared/types/requests"
import { extractId } from "../../shared/utils/records"
import { expectStatus, fetch, grabUser } from "../utils/test-server"
import { uniqueTestId } from "../utils/test-data"
import { test as testWithSettings } from "../utils/vitest-fixtures"

const admin = await grabUser("admin")
type PostAccessView = NonNullable<Content["access"]>

async function fetchAnonymous<T>(path: string): Promise<T> {
    const response = await fetch(path)
    expectStatus(response, 200)
    return await response.json() as T
}

function getPostAlertUrl(postId: string): string {
    const id = extractId(postId)
    if (!id) throw new Error(`Missing post ID for ${postId}.`)
    return `https://forum.example.test/post/${encodeURIComponent(id)}`
}

async function getPostAlertEmail(postId: string) {
    const url = getPostAlertUrl(postId)
    const [emails] = await admin.query<Array<Array<{ id: string, status: string, recipient: string, text: string, html: string }>>>(
        `SELECT id, status, recipient, text, html FROM scheduledEmail WHERE text CONTAINS ${JSON.stringify(url)};`,
    )
    expect(emails).toHaveLength(1)
    const [email] = emails
    expect(email.html).toContain(`href="${url}"`)
    return email
}

testWithSettings("blocks publication creation when publication workflows are disabled", async ({ appSettings }) => {
    const name = `Disabled publication ${uniqueTestId(8)}`

    expect(appSettings.original.publications.enabled).toBe(false)
    expectStatus(await admin.fetchRaw("/api/admin/publication/create", {
        method: "POST",
        body: { name },
    }), 403)
    expect(await admin.fetch<Publication | undefined>("/api/admin/publication")).toBeUndefined()
})

testWithSettings("creates and reads the single admin-owned publication", async ({ temporaryAccounts, appSettings }) => {
    const member = await temporaryAccounts.create("PubViewer", `Test${uniqueTestId(12)}!`)
    const name = `Test publication ${uniqueTestId(8)}`
    let created = false
    let contributorPostId: string | undefined
    let personalPostId: string | undefined

    try {
        expect(await admin.fetch<Publication | undefined>("/api/admin/publication")).toBeUndefined()
        personalPostId = await member.fetch<string>("/api/post/add", {
            method: "POST",
            body: {
                title: `Personal post ${uniqueTestId(8)}`,
                content: "Published before publication mode was enabled.",
                topics: [],
            },
        })
        expectStatus(await fetch("/api/admin/publication"), 401)
        expectStatus(await fetch("/api/admin/publication/create", { method: "POST", body: { name } }), 401)
        expectStatus(await member.fetchRaw("/api/admin/publication"), 403)
        expectStatus(await member.fetchRaw("/api/admin/publication/create", { method: "POST", body: { name } }), 403)
        expectStatus(await member.fetchRaw("/api/admin/publication/contributors/add", {
            method: "POST",
            body: { user: admin.user.id },
        }), 403)

        const invalid = await admin.fetchRaw("/api/admin/publication/create", {
            method: "POST",
            body: { name: "   " },
        })
        expectStatus(invalid, 400)

        const extraField = await admin.fetchRaw("/api/admin/publication/create", {
            method: "POST",
            body: { name, owner: member.user.id },
        })
        expectStatus(extraField, 400, "publication creation cannot supply an owner")
        expect(extraField._data).toMatchObject({ message: "owner: is not an allowed field" })

        const enabledSettings = structuredClone(appSettings.original)
        enabledSettings.publications.enabled = true
        enabledSettings.publications.contributors = false
        enabledSettings.publications.feed = true
        expectStatus(await appSettings.update(enabledSettings), 200, "enable publication workflows")

        const publication = await admin.fetch<Publication>("/api/admin/publication/create", {
            method: "POST",
            body: { name },
        })
        created = true
        const contributorPost = {
            title: `Contributor post ${uniqueTestId(8)}`,
            content: "Published by a publication contributor.",
            topics: [],
        }
        expectStatus(await member.fetchRaw("/api/post/add", {
            method: "POST",
            body: contributorPost,
        }), 403)

        expect(publication).toMatchObject({
            id: "publication:main",
            name,
            status: "active",
            owner: expect.objectContaining({ id: admin.user.id, name: admin.user.name }),
            contributors: [],
        })
        expectStatus(await member.fetchRaw("/api/profile/alert/add", {
            method: "POST",
            body: { target: publication.id },
        }), 200, "publication alerts do not require a follow")
        const alerts = await member.fetch<AlertPreview[]>("/api/profile/alert")
        expect(alerts).toContainEqual({ target: { id: publication.id, name } })
        expectStatus(await member.fetchRaw("/api/profile/alert/remove", {
            method: "POST",
            body: { target: publication.id },
        }), 204)
        expect(await member.fetch<AlertPreview[]>("/api/profile/alert")).not.toContainEqual({ target: expect.objectContaining({ id: publication.id }) })
        expect((await admin.query<Role[]>(`SELECT VALUE roles FROM ONLY ${admin.user.id};`))[0]).toContain("author")
        expect(await admin.fetch<Publication>("/api/admin/publication")).toMatchObject({
            id: publication.id,
            name,
            owner: { id: admin.user.id, name: admin.user.name },
        })

        const addContributorPath = "/api/admin/publication/contributors/add"
        expectStatus(await admin.fetchRaw(addContributorPath, {
            method: "POST",
            body: { user: member.user.id },
        }), 403, "contributor additions are off")
        expect((await admin.fetch<Publication>("/api/admin/publication")).contributors).toEqual([])
        expect((await admin.query<Role[]>(`SELECT VALUE roles FROM ONLY ${member.user.id};`))[0]).not.toContain("author")

        enabledSettings.publications.contributors = true
        expectStatus(await appSettings.update(enabledSettings), 200, "enable contributor additions")
        const added = await admin.fetch<Publication>(addContributorPath, {
            method: "POST",
            body: { user: member.user.id },
        })
        expect(added.contributors).toContainEqual(expect.objectContaining({ id: member.user.id, name: member.user.name }))
        expect((await admin.query<Role[]>(`SELECT VALUE roles FROM ONLY ${member.user.id};`))[0]).toContain("author")
        expectStatus(await admin.fetchRaw(addContributorPath, {
            method: "POST",
            body: { user: member.user.id },
        }), 409)
        expectStatus(await admin.fetchRaw(addContributorPath, {
            method: "POST",
            body: { user: "user:missing-user" },
        }), 404)
        expectStatus(await admin.fetchRaw(addContributorPath, {
            method: "POST",
            body: { user: admin.user.id },
        }), 409)

        enabledSettings.publications.contributors = false
        expectStatus(await appSettings.update(enabledSettings), 200, "disable contributor additions without removing contributors")
        contributorPostId = await member.fetch<string>("/api/post/add", {
            method: "POST",
            body: contributorPost,
        })

        const updatePath = "/api/admin/publication/update"
        const originalPublicDetails = await fetchAnonymous<PublicationDetails>("/api/publication")
        expect(originalPublicDetails).toEqual({ id: publication.id, name, prompt: { visible: true } })

        const branding = {
            name: ` ${name} Renamed `,
            description: "\n**Publication details**\n",
            prompt: { visible: true, heading: " Community News ", message: " Recent stories from our authors. " },
        }
        expect((await fetch(updatePath, { method: "POST" })).status, "anonymous branding update").toBe(401)
        expect((await member.fetchRaw(updatePath, { method: "POST", body: branding })).status, "contributor branding update").toBe(403)
        const invalidBranding = await admin.fetchRaw(updatePath, {
            method: "POST",
            body: { ...branding, prompt: { ...branding.prompt, signupEnabled: true } },
        })
        expect(invalidBranding.status, "reject a signup setting in the branding request").toBe(400)
        expect(await fetchAnonymous<PublicationDetails>("/api/publication")).toEqual(originalPublicDetails)

        const updatedBranding = await admin.fetch<Publication>(updatePath, { method: "POST", body: branding })
        expect(updatedBranding).toMatchObject({
            ...branding,
            id: publication.id,
            status: publication.status,
            owner: publication.owner,
            contributors: added.contributors,
        })
        expect(await fetchAnonymous<PublicationDetails>("/api/publication")).toEqual({ id: publication.id, ...branding })
        const publicPosts = await fetchAnonymous<Page<PostPreview>>("/api/publication/posts?sortBy=new")
        expect(publicPosts.items).toContainEqual(expect.objectContaining({
            id: contributorPostId,
            user: expect.objectContaining({ id: member.user.id, name: member.user.name }),
        }))
        expect(publicPosts.items).not.toContainEqual(expect.objectContaining({ id: personalPostId }))
        const publicPost = await fetchAnonymous<PostPreview>(`/api/post/${contributorPostId.split(":")[1]}`)
        expect(publicPost.user).toMatchObject({ id: member.user.id, name: member.user.name })
        expect(publicPost).not.toHaveProperty("access.publication")

        expectStatus(await admin.fetchRaw("/api/admin/role/add", {
            method: "POST",
            body: { user: member.user.id, role: "author" },
        }), 403)
        expectStatus(await admin.fetchRaw("/api/admin/role/remove", {
            method: "POST",
            body: { user: member.user.id, role: "author" },
        }), 403)

        const removed = await admin.fetch<Publication>("/api/admin/publication/contributors/remove", {
            method: "POST",
            body: { user: member.user.id },
        })
        expect(removed.contributors).not.toContainEqual({ id: member.user.id, name: member.user.name })
        expect((await admin.query<Role[]>(`SELECT VALUE roles FROM ONLY ${member.user.id};`))[0]).not.toContain("author")
        expectStatus(await member.fetchRaw("/api/post/add", {
            method: "POST",
            body: contributorPost,
        }), 403)
        expectStatus(await admin.fetchRaw("/api/admin/publication/contributors/remove", {
            method: "POST",
            body: { user: member.user.id },
        }), 404)

        const duplicate = await admin.fetchRaw("/api/admin/publication/create", {
            method: "POST",
            body: { name: `Another ${name}` },
        })
        expectStatus(duplicate, 409)

        await admin.fetch<Publication>(updatePath, {
            method: "POST",
            body: { name: branding.name, prompt: { visible: false } },
        })
        const publicPublication = await fetchAnonymous<PublicationDetails>("/api/publication")
        expect(publicPublication).toEqual({ id: publication.id, name: branding.name, prompt: { visible: false } })

        const disabledSettings = structuredClone(appSettings.original)
        disabledSettings.publications.enabled = false
        expectStatus(await appSettings.update(disabledSettings), 200, "disable publication workflows")
        expectStatus(await admin.fetchRaw("/api/admin/publication/contributors/add", {
            method: "POST",
            body: { user: member.user.id },
        }), 403)
        expect((await admin.fetchRaw(updatePath, { method: "POST", body: branding })).status, "branding while publications are disabled").toBe(403)
        const publicationAfterDisable = await fetchAnonymous<PublicationDetails>("/api/publication")
        expect(publicationAfterDisable).toEqual(publicPublication)
        const postsAfterDisable = await fetchAnonymous<Page<PostPreview>>("/api/publication/posts?sortBy=new")
        expect(postsAfterDisable.items).toContainEqual(expect.objectContaining({ id: contributorPostId }))
    }
    finally {
        if (created || personalPostId) {
            await admin.query(`
                ${contributorPostId ? `DELETE publicationContent WHERE content = ${contributorPostId}; DELETE ${contributorPostId};` : ""}
                ${personalPostId ? `DELETE ${personalPostId};` : ""}
                ${created ? `DELETE alert WHERE user = ${member.user.id} AND target = publication:main; DELETE publication:main; UPDATE ${admin.user.id} SET roles = array::difference(roles, ["author"]); UPDATE ${member.user.id} SET roles = array::difference(roles, ["author"]);` : ""}
            `)
        }
    }
})

testWithSettings("reports analytics for active publication stories only", async ({ temporaryAccounts }) => {
    const path = "/api/admin/publication/analytics"
    const suffix = uniqueTestId(12)
    const member = await temporaryAccounts.create("PubAnalytics", `Test${suffix}!`)
    const older = `post:analyticsOlder${suffix}`
    const newer = `post:analyticsNewer${suffix}`
    const archived = `post:analyticsArchived${suffix}`
    const standalone = `post:analyticsStandalone${suffix}`
    const comment = `comment:analytics${suffix}`
    const reply = `comment:analyticsReply${suffix}`
    const hour = 60 * 60 * 1000
    const cutoff = Date.now() - 30 * 24 * hour
    const olderTime = new Date(cutoff - hour).toISOString()
    const newerTime = new Date(cutoff + hour).toISOString()

    expect((await fetch(path)).status, "anonymous analytics request").toBe(401)
    expect((await member.fetchRaw(path)).status, "non-admin analytics request").toBe(403)
    expect((await admin.fetchRaw(path)).status, "publication not configured").toBe(404)

    await admin.query(`CREATE ONLY publication:main SET name = "Analytics test", owner = ${admin.user.id};`)
    try {
        const emptyReport = await admin.fetchRaw<PublicationAnalytics>(path)
        expect(emptyReport.status, "analytics for an empty publication").toBe(200)
        expect(emptyReport.headers.get("cache-control")).toBe("private, no-store")
        expect(emptyReport._data).toEqual({
            totals: {
                stories: { total: 0, recent: 0, members: 0 },
                visits: 0,
                comments: 0,
                followers: 0,
            },
            latest: [],
            mostVisited: [],
            mostDiscussed: [],
        })

        await admin.query(`
            CREATE ONLY ${older} SET user = ${admin.user.id}, title = "Older story", content = "Older story body",
                time = d"${olderTime}";
            CREATE ONLY ${newer} SET user = ${admin.user.id}, title = "Newer story", content = "Newer story body",
                time = d"${newerTime}", visits = 8;
            CREATE ONLY ${archived} SET user = ${admin.user.id}, title = "Archived story", content = "Archived story body",
                status = "archived", visits = 80;
            CREATE ONLY ${standalone} SET user = ${admin.user.id}, title = "Standalone post", content = "Standalone post body",
                visits = 90;
            CREATE ONLY publicationContent SET publication = publication:main, content = ${older};
            CREATE ONLY publicationContent SET publication = publication:main, content = ${newer},
                requiredTier = subscriptionTier:basic;
            CREATE ONLY publicationContent SET publication = publication:main, content = ${archived},
                requiredTier = subscriptionTier:basic;
            CREATE ONLY ${comment} SET user = ${member.user.id}, context = ${older}, replyTo = ${older}, content = "First comment";
            CREATE ONLY ${reply} SET user = ${member.user.id}, context = ${older}, replyTo = ${comment}, content = "Nested reply";
            CREATE ONLY alert SET user = ${member.user.id}, target = publication:main;
            CREATE ONLY alert SET user = ${admin.user.id}, target = publication:main;
            CREATE ONLY alert SET user = ${member.user.id}, target = ${admin.user.id};
        `)

        const olderStory = { id: older, title: "Older story", publishedAt: expect.any(String), visits: 0, comments: 2 }
        const newerStory = { id: newer, title: "Newer story", publishedAt: expect.any(String), visits: 7, comments: 0 }
        const analytics = await admin.fetch<PublicationAnalytics>(path)
        expect(analytics).toEqual({
            totals: {
                stories: { total: 2, recent: 1, members: 1 },
                visits: 7,
                comments: 2,
                followers: 2,
            },
            latest: [newerStory, olderStory],
            mostVisited: [newerStory, olderStory],
            mostDiscussed: [olderStory, newerStory],
        })
        expect(analytics.latest.map(story => Date.parse(story.publishedAt))).toEqual([
            Date.parse(newerTime),
            Date.parse(olderTime),
        ])
    }
    finally {
        await admin.query(`
            DELETE ${reply};
            DELETE ${comment};
            DELETE publicationContent WHERE publication = publication:main;
            DELETE ${older};
            DELETE ${newer};
            DELETE ${archived};
            DELETE ${standalone};
            DELETE publication:main;
        `)
    }
})

testWithSettings("matches post alerts by author, topic, and publication without duplicate notifications", async ({ temporaryAccounts, appSettings }) => {
    const suffix = uniqueTestId(12)
    const topic = `topic:alerts${suffix}`
    const author = admin.user.id
    const publication = "publication:main"
    const password = `Test${suffix}!`
    const topicReader = await temporaryAccounts.create("TopicAlert", password)
    const publicationReader = await temporaryAccounts.create("PubAlert", password)
    const multiReader = await temporaryAccounts.create("MultiAlert", password)
    const blockedReader = await temporaryAccounts.create("BlockAlert", password)
    const [originalRoles] = await admin.query<Role[]>(`SELECT VALUE roles FROM ONLY ${author};`)
    const postIds: string[] = []
    let publicationCreated = false

    const publish = async (title: string, topics: string[], content: string) => {
        const postId = await admin.fetch<string>("/api/post/add", {
            method: "POST",
            body: { title, topics, content },
        })
        postIds.push(postId)
        const [notifications] = await admin.query<Array<Array<Pick<Notification, "recipient">>>>(
            `SELECT recipient FROM notification WHERE context = ${postId};`,
        )
        return { postId, recipients: notifications.map(notification => notification.recipient).sort() }
    }

    try {
        expectStatus(await appSettings.update({
            ...appSettings.original,
            publications: { ...appSettings.original.publications, enabled: true, feed: true },
        }), 200)
        await admin.fetch<Publication>("/api/admin/publication/create", {
            method: "POST",
            body: { name: `Post alerts ${suffix}` },
        })
        publicationCreated = true

        await admin.query(`
            CREATE ONLY ${topic} SET moderation.maxPostInterval = 0;
            UPDATE ${topicReader.user.id} SET topics = [${topic}];
            UPDATE ${publicationReader.user.id} SET following = [${author}];
            UPDATE userSettings SET notifications = { inApp: false, email: true } WHERE user = ${publicationReader.user.id};
            UPDATE ${multiReader.user.id} SET topics = [${topic}], following = [${author}];
            UPDATE ${blockedReader.user.id} SET following = [${author}];
        `)
        for (const { reader, targets } of [
            { reader: topicReader, targets: [topic] },
            { reader: publicationReader, targets: [author, publication] },
            { reader: multiReader, targets: [author, topic, publication] },
            { reader: blockedReader, targets: [author, publication] },
            { reader: admin, targets: [publication] },
        ]) {
            for (const target of targets) {
                expectStatus(await reader.fetchRaw("/api/profile/alert/add", {
                    method: "POST",
                    body: { target },
                }), 200)
            }
        }
        expectStatus(await blockedReader.fetchRaw("/api/profile/filters/block", {
            method: "POST",
            body: { target: author },
        }), 200)

        const publicMediaPath = `/cdn/image/alert${suffix}`
        const publicPost = await publish(`Publication alert ${suffix}`, [topic],
            `**Public preview** ![Embedded image](${publicMediaPath}) ${"word ".repeat(100)}Body beyond the excerpt.`)
        expect(publicPost.recipients).toEqual([
            blockedReader.user.id,
            multiReader.user.id,
            topicReader.user.id,
        ].sort())
        const publicEmail = await getPostAlertEmail(publicPost.postId)
        const { email } = await publicationReader.fetch<Pick<Account, "email">>("/api/profile/account")
        expect(publicEmail.recipient).toBe(email)
        const [, , publicExcerpt] = publicEmail.text.split("\n\n")
        expect(publicExcerpt).toMatch(/^Public preview .+\.\.\.$/)
        expect(publicExcerpt.length).toBeLessThanOrEqual(256)
        expect(publicEmail.html).toContain(publicExcerpt)
        for (const body of [publicEmail.text, publicEmail.html]) {
            expect(body).not.toContain("Body beyond the excerpt.")
            expect(body).not.toContain(publicMediaPath)
        }

        const rejectedTitle = `Rejected alert ${suffix}`
        const rejected = await admin.fetchRaw("/api/post/add", {
            method: "POST",
            body: {
                title: rejectedTitle,
                topics: [topic],
                content: "This post should not be published.",
                requiredTier: `subscriptionTier:missing${suffix}`,
            },
        })
        const marker = JSON.stringify(rejectedTitle)
        const [rejectedPosts, rejectedNotifications, rejectedEmails] = await admin.query<string[][]>(`
            SELECT VALUE id FROM post WHERE user = ${author} AND title = ${marker};
            SELECT VALUE id FROM notification WHERE message CONTAINS ${marker};
            SELECT VALUE id FROM scheduledEmail WHERE text CONTAINS ${marker};
        `)
        postIds.push(...rejectedPosts)
        expectStatus(rejected, 400, "reject publication post with a missing membership tier")
        expect(rejectedPosts).toEqual([])
        expect(rejectedNotifications).toEqual([])
        expect(rejectedEmails).toEqual([])

        await appSettings.restore()
        await admin.query(`
            UPDATE userSettings SET notifications.inApp = true WHERE user = ${publicationReader.user.id};
        `)
        const shortPost = await publish(`Personal alert ${suffix}`, [], "A short post body.")
        expect(shortPost.recipients).toEqual([multiReader.user.id, publicationReader.user.id].sort())
        const shortEmail = await getPostAlertEmail(shortPost.postId)
        expect(shortEmail.recipient).toBe(email)
        expect(shortEmail.text).toContain(`Personal alert ${suffix}\n\nA short post body.`)
        expect(shortEmail.html).toContain(`<h3>Personal alert ${suffix}</h3>`)
        expect(shortEmail.html).toMatch(/<p(?:\s[^>]*)?>A short post body\.<\/p>/)

        expectStatus(await admin.fetchRaw(`/api/post/${extractId(shortPost.postId)}/archive`, { method: "POST" }), 200)
        const [status] = await admin.query<[Content["status"]]>(`SELECT VALUE status FROM ONLY ${shortPost.postId};`)
        expect(status).toBe("archived")
        const archivedEmail = await getPostAlertEmail(shortPost.postId)
        expect(archivedEmail.id).toBe(shortEmail.id)
        expect(["pending", "retrying", "sending"]).toContain(archivedEmail.status)
    }
    finally {
        for (const postId of postIds) {
            await admin.query(`
                DELETE scheduledEmail WHERE text CONTAINS ${JSON.stringify(getPostAlertUrl(postId))};
                DELETE notification WHERE context = ${postId};
                DELETE publicationContent WHERE content = ${postId};
                DELETE ${postId};
            `)
        }
        if (publicationCreated) {
            await admin.query(`DELETE ${publication}; UPDATE ${author} SET roles = ${JSON.stringify(originalRoles)};`)
        }
        await admin.query(`DELETE ${topic};`)
    }
})

testWithSettings("gates paid post details, feeds, comments, and attached images", async ({ temporaryAccounts, appSettings }) => {
    const member = await temporaryAccounts.create(`Paid${uniqueTestId(8)}`, `Test${uniqueTestId(12)}!`)
    const suffix = uniqueTestId(12)
    const topicId = `topic:publication${suffix}`
    const tierId = `subscriptionTier:publication${suffix}`
    const mediaId = `media:publication${suffix}`
    const checkoutId = `checkout:publication${suffix}`
    const subscriptionId = `subscription:publication${suffix}`
    const invoiceId = `subscriptionInvoice:publication${suffix}`
    const failedRenewalInvoiceId = `subscriptionInvoice:failedRenewal${suffix}`
    const eventId = `paymentEvent:publication${suffix}`
    const adjustmentId = `paymentAdjustment:publication${suffix}`
    const pinId = `pin:publication${suffix}`
    const postIds: string[] = []
    let previewImageId: string | undefined
    let commentId: string | undefined
    let publicationCreated = false

    try {
        const enabledSettings = structuredClone(appSettings.original)
        enabledSettings.publications.enabled = true
        enabledSettings.publications.feed = true
        expectStatus(await appSettings.update(enabledSettings), 200)

        await admin.fetch<Publication>("/api/admin/publication/create", {
            method: "POST",
            body: { name: `Paid test ${suffix}` },
        })
        publicationCreated = true
        await admin.query(`UPDATE userSettings SET notifications = { inApp: false, email: true } WHERE user = ${member.user.id};`)
        expectStatus(await member.fetchRaw("/api/profile/alert/add", {
            method: "POST",
            body: { target: "publication:main" },
        }), 200)

        await admin.query(`
            CREATE ONLY ${topicId};
            CREATE ONLY ${tierId} SET name = "Publication Plus ${suffix}", level = 2;
            CREATE ONLY ${mediaId} SET
                user = ${admin.user.id},
                category = "image",
                type = "png",
                tokens = 0,
                origin = "http://localhost",
                status = "active",
                description = "Paid post attachment";
        `)

        const privateMarker = `privatebody${suffix}`
        const excerptText = `Public excerpt ${suffix}`
        const protectedPath = `/cdn/image/${mediaId.split(":")[1]}`
        const excerpt = `**${excerptText}** ![Protected image](${protectedPath}) [View image](${protectedPath})`
        const upload = new FormData()
        const png = await readFile(new URL("../../public/images/surrealdb-icon.png", import.meta.url))
        upload.append("file", new Blob([new Uint8Array(png)], { type: "image/png" }), "preview.png")
        const { media: previewImage } = await admin.fetch<{ media: Image }>("/api/image/upload", { method: "POST", body: upload })
        previewImageId = previewImage.id
        expectStatus(await admin.fetchRaw("/api/post/add", {
            method: "POST",
            body: { title: `Invalid preview ${suffix}`, content: "Not attached.", topics: [], images: [mediaId], previewImage: previewImageId },
        }), 400)
        const basicPostId = await admin.fetch<string>("/api/post/add", {
            method: "POST",
            body: {
                title: `Paid post ${suffix}`,
                content: `Full paid body ${privateMarker}`,
                tags: ["spoiler"],
                topics: [topicId],
                images: [mediaId, previewImageId],
                previewImage: previewImageId,
                requiredTier: "subscriptionTier:basic",
                publicExcerpt: excerpt,
            },
        })
        postIds.push(basicPostId)
        await admin.query(`
            UPDATE ${basicPostId} SET edited = true, timeEdited = time::now(), visits = 7;
            CREATE ONLY moderation:publication${suffix} SET subject = ${basicPostId}, slowed = 30;
        `)

        const plusPostId = await admin.fetch<string>("/api/post/add", {
            method: "POST",
            body: {
                title: `Plus post ${suffix}`,
                content: `Higher tier body ${suffix}`,
                tags: [],
                topics: [],
                images: [],
                requiredTier: tierId,
            },
        })
        postIds.push(plusPostId)

        const excerptEmail = await getPostAlertEmail(basicPostId)
        for (const body of [excerptEmail.text, excerptEmail.html]) {
            expect(body).toContain(excerptText)
            expect(body).not.toContain(privateMarker)
            expect(body).not.toContain(protectedPath)
        }
        const promptEmail = await getPostAlertEmail(plusPostId)
        for (const body of [promptEmail.text, promptEmail.html]) {
            expect(body).toContain(`Plus post ${suffix}`)
            expect(body).toContain("A membership is required to read this post.")
            expect(body).not.toContain(`Higher tier body ${suffix}`)
            expect(body).not.toContain(excerptText)
        }

        const postPath = (postId: string) => `/api/post/${postId.split(":")[1]}`
        const anonymousPost = await fetchAnonymous<Post>(postPath(basicPostId))
        const previewUrl = `/cdn/post/${extractId(basicPostId)}/preview-image`
        expect(anonymousPost).toMatchObject({
            id: basicPostId,
            content: "",
            tags: ["spoiler"],
            topics: [topicId],
            votes: { positive: [admin.user.id] },
            moderation: { slowed: 30 },
            edited: true,
            timeEdited: expect.any(String),
            images: [],
            previewImage: { id: previewImageId, url: previewUrl },
            comments: [],
            access: { tier: { name: "Basic", level: 1 }, publicExcerpt: excerpt },
        })
        expect(anonymousPost.score).toBeGreaterThan(0)
        expect(anonymousPost.visits).toBeGreaterThanOrEqual(7)
        expect(anonymousPost.content).not.toContain(privateMarker)
        const anonymousPostResponse = await fetch(postPath(basicPostId))
        expectStatus(anonymousPostResponse, 200)
        expect(anonymousPostResponse.headers.get("cache-control")).toBe("private, no-store")
        const delivered = await fetch(previewUrl)
        expectStatus(delivered, 200)
        expect(delivered.headers.get("cache-control")).toBe("private, no-store")
        const originalPreviewPath = `/cdn/image/${extractId(previewImageId)}`
        const original = await admin.fetchRaw<ArrayBuffer, "arrayBuffer">(originalPreviewPath, { responseType: "arrayBuffer" })
        expectStatus(original, 200)
        expect(await delivered.arrayBuffer()).toEqual(original._data)
        expectStatus(await fetch(originalPreviewPath), 404)
        expectStatus(await fetch(`/cdn/post/${extractId(plusPostId)}/preview-image`), 404)
        expectStatus(await admin.fetchRaw(`${postPath(basicPostId)}/edit`, {
            method: "POST",
            body: { content: "Unchanged preview selection.", previewImage: mediaId },
        }), 400, "post edits cannot change the preview image")

        const memberPost = await member.fetch<{
            content: string
            images: unknown[]
            access?: PostAccessView
        }>(postPath(basicPostId))
        expect(memberPost).toMatchObject({
            content: "",
            images: [],
            access: { tier: { name: "Basic", level: 1 }, publicExcerpt: excerpt },
        })

        await admin.query(`
            LET $paidThrough = time::now() + 30d;
            CREATE ONLY ${checkoutId} SET
                user = ${member.user.id},
                mode = "subscription",
                items = [{
                    name: "Basic",
                    price: 500,
                    quantity: 1,
                    type: "membership",
                    status: "fulfilled",
                    fulfillment: { tier: subscriptionTier:basic },
                    subscription: { interval: "month" }
                }],
                status = "complete",
                currency = "usd",
                completedAt = time::now();
            CREATE ONLY ${subscriptionId} SET
                checkout = ${checkoutId},
                status = "active",
                cancelAtExpiry = true,
                startsAt = time::now() - 30d,
                expiresAt = $paidThrough;
            CREATE ONLY ${invoiceId} SET
                subscription = ${subscriptionId},
                provider = { invoiceId: "publication-${suffix}" },
                status = "paid",
                amount = 500,
                currency = "usd",
                periodStart = time::now() - 30d,
                periodEnd = $paidThrough,
                paidAt = time::now();
            CREATE ONLY ${pinId} SET
                item = ${basicPostId},
                user = ${admin.user.id},
                active = true;
        `)

        commentId = await admin.fetch<string>("/api/comment/add", {
            method: "POST",
            body: {
                context: basicPostId,
                replyTo: basicPostId,
                content: `Paid discussion ${suffix}`,
                tags: [],
            },
        })

        const activeMemberPost = await member.fetch<{
            content: string
            images: unknown[]
            comments: unknown[]
            access?: PostAccessView
        }>(postPath(basicPostId))
        expect(activeMemberPost.content).toContain(privateMarker)
        expect(activeMemberPost.access).toEqual({
            tier: { name: "Basic", level: 1 },
            publicExcerpt: excerpt,
        })
        expect(activeMemberPost.images).toEqual([
            expect.objectContaining({ id: mediaId, description: "Paid post attachment" }),
            expect.objectContaining({ id: previewImageId }),
        ])
        expect(activeMemberPost.comments).toHaveLength(1)

        const activeProfile = await member.fetch<{
            membership?: { name: string, status: "active", tier: number }
        }>("/api/profile/authenticate")
        expect(activeProfile.membership).toEqual({ name: "Basic", status: "active", tier: 1 })

        const allowedImageMetadata = await member.fetchRaw(`/api/image/${mediaId.split(":")[1]}`)
        expectStatus(allowedImageMetadata, 200)
        expect(allowedImageMetadata.headers.get("cache-control")).toBe("private, no-store")

        await admin.query(`
            CREATE ONLY ${failedRenewalInvoiceId} SET
                subscription = ${subscriptionId},
                provider = { invoiceId: "failed-renewal-${suffix}" },
                status = "failed",
                amount = 500,
                currency = "usd",
                periodStart = time::now() + 30d,
                periodEnd = time::now() + 60d;
        `)
        const failedRenewalPost = await member.fetch<{ content: string, access?: PostAccessView }>(postPath(basicPostId))
        expect(failedRenewalPost.content).toContain(privateMarker)

        const insufficientTierPost = await member.fetch<{ content: string, access?: PostAccessView }>(postPath(plusPostId))
        expect(insufficientTierPost).toMatchObject({
            content: "",
            access: {
                tier: { name: `Publication Plus ${suffix}`, level: 2 },
            },
        })

        const feed = await fetchAnonymous<{
            items: Array<{ id: string, content: string, images: unknown[], access?: PostAccessView }>
        }>("/api/post")
        const feedPost = feed.items.find(item => item.id === basicPostId)
        expect(feedPost).toMatchObject({
            content: "",
            images: [],
            access: { tier: { name: "Basic", level: 1 }, publicExcerpt: excerpt },
        })

        const pinned = await fetchAnonymous<Array<{
            item: { id: string, content: string, images: unknown[], access?: PostAccessView }
        }>>("/api/feed/pinned")
        const pinnedPost = pinned.find(pin => pin.item.id === basicPostId)?.item
        expect(pinnedPost).toMatchObject({
            content: "",
            images: [],
            previewImage: { id: previewImageId, url: previewUrl },
            access: { tier: { name: "Basic", level: 1 }, publicExcerpt: excerpt },
        })

        const search = await fetchAnonymous<{ items: Array<{ id: string }> }>(
            `/api/feed/search?text=${encodeURIComponent(privateMarker)}&type=post`,
        )
        expect(search.items.some(item => item.id === basicPostId)).toBe(false)
        const commentSearch = await fetchAnonymous<{ items: Array<{ id: string }> }>(
            `/api/feed/search?text=${encodeURIComponent(`Paid discussion ${suffix}`)}&type=comment`,
        )
        expect(commentSearch.items.some(item => item.id === commentId)).toBe(false)

        expectStatus(await fetch(`/api/image/${mediaId.split(":")[1]}`), 404)
        expectStatus(await member.fetchRaw(`/api/image/${mediaId.split(":")[1]}`), 200)
        expectStatus(await fetch(`/cdn/image/${mediaId.split(":")[1]}`), 404)

        await admin.query(`
            UPDATE ${checkoutId} SET items[0].fulfillment.tier = ${tierId};
        `)
        const higherTierPost = await member.fetch<{ content: string }>(postPath(plusPostId))
        expect(higherTierPost.content).toContain(`Higher tier body ${suffix}`)

        await admin.query(`
            UPDATE ${subscriptionId} SET expiresAt = time::now() - 1d;
        `)
        const expiredPost = await member.fetch<{ content: string, access?: PostAccessView }>(postPath(basicPostId))
        expect(expiredPost).toMatchObject({
            content: "",
            access: { tier: { name: "Basic", level: 1 }, publicExcerpt: excerpt },
        })

        await admin.query(`
            LET $paidThrough = time::now() + 30d;
            UPDATE ${subscriptionId} SET expiresAt = $paidThrough;
            UPDATE ${invoiceId} SET periodEnd = $paidThrough;
            UPDATE ${checkoutId} SET items[0].fulfillment.tier = subscriptionTier:basic;
            CREATE ONLY ${eventId} SET
                event = { id: "publication-${suffix}", type: "charge.refunded" },
                invoice = ${invoiceId},
                resource = {
                    type: "payment_adjustment",
                    kind: "refund",
                    status: "succeeded",
                    fullRefund: false
                };
            CREATE ONLY ${adjustmentId} SET
                kind = "provider_adjustment",
                target = ${invoiceId},
                events = [${eventId}],
                status = "review";
        `)
        const partialRefundPost = await member.fetch<{ content: string, access?: PostAccessView }>(postPath(basicPostId))
        expect(partialRefundPost.content).toContain(privateMarker)

        await admin.query(`
            UPDATE ${eventId} SET
                resource.status = "failed",
                resource.fullRefund = true;
        `)
        const failedRefundPost = await member.fetch<{ content: string }>(postPath(basicPostId))
        expect(failedRefundPost.content).toContain(privateMarker)

        await admin.query(`UPDATE ${eventId} SET resource.status = "succeeded";`)
        const refundedPost = await member.fetch<{
            content: string
            images: unknown[]
            comments: unknown[]
            access?: PostAccessView
        }>(postPath(basicPostId))
        expect(refundedPost).toMatchObject({
            content: "",
            images: [],
            comments: [],
            access: { tier: { name: "Basic", level: 1 }, publicExcerpt: excerpt },
        })
        const refundedProfile = await member.fetch<{
            membership?: { status: "active", tier: number }
        }>("/api/profile/authenticate")
        expect(refundedProfile.membership).toBeUndefined()
        expectStatus(await member.fetchRaw("/api/comment/add", {
            method: "POST",
            body: {
                context: basicPostId,
                replyTo: basicPostId,
                content: "Unauthorized comment",
                tags: [],
            },
        }), 403)
        const deniedImageMetadata = await member.fetchRaw(`/api/image/${mediaId.split(":")[1]}`)
        expectStatus(deniedImageMetadata, 404)
        expect(deniedImageMetadata._data).toMatchObject({
            statusCode: 404,
            statusMessage: "Image not found.",
            message: "Image not found.",
        })
        const deniedImageCdn = await member.fetchRaw(`/cdn/image/${mediaId.split(":")[1]}`)
        expectStatus(deniedImageCdn, 404)

        await admin.query(`UPDATE ${basicPostId} SET images = [${previewImage.id}, ${mediaId}];`)
        const reorderedPost = await fetchAnonymous<Post>(postPath(basicPostId))
        expect(reorderedPost).toMatchObject({
            images: [],
            previewImage: { id: previewImage.id, url: previewUrl },
        })

        const privateSettings = structuredClone(enabledSettings)
        privateSettings.admin.access.private = true
        expectStatus(await appSettings.update(privateSettings), 200)
        expectStatus(await fetch(previewUrl), 401)
        expectStatus(await admin.fetchRaw(previewUrl), 200)
        await appSettings.restore()

        await admin.query(`UPDATE ${previewImage.id} SET status = "archived";`)
        const postWithArchivedPreview = await fetchAnonymous<Post>(postPath(basicPostId))
        expect(postWithArchivedPreview).toMatchObject({
            content: "",
            images: [],
            comments: [],
            access: { tier: { name: "Basic", level: 1 }, publicExcerpt: excerpt },
        })
        expect(postWithArchivedPreview).not.toHaveProperty("previewImage")
        expectStatus(await fetch(previewUrl), 404, "an archived selection cannot be served as a post preview")
    }
    finally {
        if (commentId) {
            await admin.query(`DELETE notification WHERE context = ${commentId};`)
        }
        if (postIds.length > 0) {
            const ids = `[${postIds.join(", ")}]`
            for (const postId of postIds) {
                await admin.query(`DELETE scheduledEmail WHERE text CONTAINS ${JSON.stringify(getPostAlertUrl(postId))};`)
            }
            await admin.query(`
                DELETE pin WHERE item IN ${ids};
                DELETE comment WHERE context IN ${ids};
                DELETE post WHERE id IN ${ids};
            `)
        }
        await admin.query(`
            DELETE paymentAdjustment WHERE target = ${invoiceId};
            DELETE paymentEvent WHERE event.id = "publication-${suffix}";
            DELETE ${invoiceId};
            DELETE ${failedRenewalInvoiceId};
            DELETE ${subscriptionId};
            DELETE ${checkoutId};
            DELETE ${mediaId};
            DELETE ${tierId};
            DELETE ${topicId};
        `)
        if (previewImageId) await admin.query(`DELETE ${previewImageId};`)
        if (publicationCreated) {
            await admin.query(`
                DELETE publication:main;
                UPDATE ${admin.user.id} SET roles = array::difference(roles, ["author"]);
            `)
        }
    }
})

testWithSettings("gates supported non-post publication content types and their media", async ({ appSettings }) => {
    const suffix = uniqueTestId(12)
    const topicId = `topic:publication${suffix}`
    const imageId = `media:publicationImage${suffix}`
    const audioId = `media:publicationAudio${suffix}`
    const linkId = `link:publication${suffix}`
    const galleryId = `gallery:publication${suffix}`
    const recordingId = `recording:publication${suffix}`
    const contentIds = [linkId, galleryId, recordingId]
    const publicationContentIds = contentIds.map((_, index) => `publicationContent:publication${suffix}${index}`)
    const pinIds = contentIds.slice(0, 2).map((_, index) => `pin:publication${suffix}${index}`)
    const excerpt = `Public excerpt ${suffix}`
    const privateLinkDescription = `Private link description ${suffix}`
    const privateGalleryDescription = `Private gallery description ${suffix}`
    const privateRecordingDescription = `Private recording description ${suffix}`
    let publicationCreated = false

    try {
        const enabledSettings = structuredClone(appSettings.original)
        enabledSettings.publications.enabled = true
        enabledSettings.publications.feed = true
        expectStatus(await appSettings.update(enabledSettings), 200)
        await admin.fetch<Publication>("/api/admin/publication/create", {
            method: "POST",
            body: { name: `Gated content ${suffix}` },
        })
        publicationCreated = true

        await admin.query(`
            CREATE ONLY ${topicId};
            CREATE ONLY ${imageId} SET
                user = ${admin.user.id}, category = "image", type = "jpeg",
                origin = "https://example.invalid", tokens = 0, status = "active",
                description = "Private attached image", visits = 1;
            CREATE ONLY ${audioId} SET
                user = ${admin.user.id}, category = "audio", type = "mp3",
                origin = "https://example.invalid", tokens = 0, status = "active",
                description = "Private attached audio", visits = 1;
            CREATE ONLY ${linkId} SET
                user = ${admin.user.id},
                title = "Gated link ${suffix}",
                url = "https://example.invalid/private-${suffix}",
                description = "${privateLinkDescription}",
                preview = { title: "Private preview", description: "${suffix}" },
                topics = [${topicId}];
            CREATE ONLY ${galleryId} SET
                user = ${admin.user.id},
                title = "Gated gallery ${suffix}",
                description = "${privateGalleryDescription}",
                images = [${imageId}],
                topics = [${topicId}];
            CREATE ONLY ${recordingId} SET
                user = ${admin.user.id},
                media = ${audioId},
                title = "Gated recording ${suffix}",
                description = "${privateRecordingDescription}",
                topics = [${topicId}];
        `)
        await admin.query(`
            CREATE ONLY ${publicationContentIds[0]} SET
                publication = publication:main, content = ${linkId},
                requiredTier = subscriptionTier:basic, publicExcerpt = "${excerpt}";
            CREATE ONLY ${publicationContentIds[1]} SET
                publication = publication:main, content = ${galleryId},
                requiredTier = subscriptionTier:basic, publicExcerpt = "${excerpt}";
            CREATE ONLY ${publicationContentIds[2]} SET
                publication = publication:main, content = ${recordingId},
                requiredTier = subscriptionTier:basic, publicExcerpt = "${excerpt}";
            CREATE ONLY ${pinIds[0]} SET item = ${linkId}, user = ${admin.user.id}, active = true;
            CREATE ONLY ${pinIds[1]} SET item = ${galleryId}, user = ${admin.user.id}, active = true;
        `)

        async function fetchRestricted<T>(path: string): Promise<T> {
            const response = await fetch(path)
            expectStatus(response, 200)
            expect(response.headers.get("cache-control")).toBe("private, no-store")
            return await response.json() as T
        }

        const link = await fetchRestricted<{
            url: string
            description: string
            preview: Record<string, unknown>
            access?: Content["access"]
        }>(`/api/link/${linkId.split(":")[1]}`)
        expect(link).toMatchObject({
            url: "",
            description: "",
            preview: {},
            access: { tier: { name: "Basic", level: 1 }, publicExcerpt: excerpt },
        })
        expect(JSON.stringify(link)).not.toContain(privateLinkDescription)

        const gallery = await fetchRestricted<{
            description: string
            images: unknown[]
            access?: Content["access"]
        }>(`/api/gallery/${galleryId.split(":")[1]}`)
        expect(gallery).toMatchObject({
            description: "",
            images: [],
            access: { tier: { name: "Basic", level: 1 }, publicExcerpt: excerpt },
        })
        expect(JSON.stringify(gallery)).not.toContain(privateGalleryDescription)

        const recording = await fetchRestricted<{
            description: string
            media?: unknown
            access?: Content["access"]
        }>(`/api/recording/${recordingId.split(":")[1]}`)
        expect(recording).toMatchObject({
            description: "",
            access: { tier: { name: "Basic", level: 1 }, publicExcerpt: excerpt },
        })
        expect(recording).not.toHaveProperty("media")
        expect(JSON.stringify(recording)).not.toContain(privateRecordingDescription)

        const pinnedResponse = await fetch("/api/feed/pinned")
        expectStatus(pinnedResponse, 200, await pinnedResponse.clone().text())
        const pinned = await pinnedResponse.json() as Array<{
            item: { id: string, content?: string, description?: string, images?: unknown[] }
        }>
        expect(pinned.find(pin => pin.item.id === linkId)?.item).toMatchObject({ url: "", description: "" })
        expect(pinned.find(pin => pin.item.id === galleryId)?.item).toMatchObject({ description: "", images: [] })

        for (const [type, marker] of [
            ["link", privateLinkDescription],
            ["gallery", privateGalleryDescription],
        ]) {
            const results = await fetchAnonymous<{ items: Array<{ id: string }> }>(
                `/api/feed/search?type=${type}&text=${encodeURIComponent(marker)}`,
            )
            expect(results.items.some(item => contentIds.includes(item.id))).toBe(false)
        }

        expectStatus(await fetch(`/api/image/${imageId.split(":")[1]}`), 404)
        expectStatus(await fetch(`/cdn/image/${imageId.split(":")[1]}`), 404)
        expectStatus(await fetch(`/cdn/audio/${audioId.split(":")[1]}.mp3`), 404)
    }
    finally {
        for (const id of pinIds) await admin.query(`DELETE ${id};`)
        for (const id of publicationContentIds) await admin.query(`DELETE ${id};`)
        for (const id of contentIds) await admin.query(`DELETE ${id};`)
        await admin.query(`DELETE ${imageId}; DELETE ${audioId}; DELETE ${topicId};`)
        if (publicationCreated) {
            await admin.query(`
                DELETE publication:main;
                UPDATE ${admin.user.id} SET roles = array::difference(roles, ["author"]);
            `)
        }
    }
})

testWithSettings("keeps community threads public in publication mode", async ({ appSettings }) => {
    const suffix = uniqueTestId(12)
    const imageId = `media:publicationThreadImage${suffix}`
    const threadId = `thread:publicationPublic${suffix}`
    const pinId = `pin:publicationPublic${suffix}`
    const content = `Public thread ${suffix}`

    try {
        const enabledSettings = structuredClone(appSettings.original)
        enabledSettings.publications.enabled = true
        enabledSettings.publications.feed = true
        enabledSettings.publications.threads.enabled = true
        expectStatus(await appSettings.update(enabledSettings), 200)

        await admin.query(`
            CREATE ONLY ${imageId} SET
                user = ${admin.user.id}, category = "image", type = "jpeg",
                origin = "https://example.invalid", tokens = 0, status = "active",
                description = "Public thread image", visits = 1;
            CREATE ONLY ${threadId} SET
                user = ${admin.user.id}, content = "${content}", images = [${imageId}];
            CREATE ONLY ${pinId} SET item = ${threadId}, user = ${admin.user.id}, active = true;
        `)

        const threadResponse = await fetch(`/api/thread/${threadId.split(":")[1]}`)
        expectStatus(threadResponse, 200)
        const thread = await threadResponse.json() as {
            content: string
            images: Array<{ id: string }>
            access?: unknown
        }
        expect(thread).toMatchObject({ content, images: [{ id: imageId }] })
        expect(thread).not.toHaveProperty("access")

        const imageResponse = await fetch(`/api/image/${imageId.split(":")[1]}`)
        expectStatus(imageResponse, 200)

        const pinnedResponse = await fetch("/api/feed/pinned")
        expectStatus(pinnedResponse, 200, await pinnedResponse.clone().text())
        const pinned = await pinnedResponse.json() as Array<{
            item: { id: string, content?: string, access?: unknown }
        }>
        const pinnedThread = pinned.find(pin => pin.item.id === threadId)?.item
        expect(pinnedThread).toMatchObject({ content })
        expect(pinnedThread).not.toHaveProperty("access")

        const search = await fetchAnonymous<{ items: Array<{ id: string }> }>(
            `/api/feed/search?type=thread&text=${encodeURIComponent(content)}`,
        )
        expect(search.items.some(item => item.id === threadId)).toBe(true)
    }
    finally {
        await admin.query(`DELETE ${pinId}; DELETE ${threadId}; DELETE ${imageId};`)
    }
})

testWithSettings("deletes pins when their content is deleted", async () => {
    const suffix = uniqueTestId(12)
    const contentIds = [
        `post:pinCascade${suffix}`,
        `link:pinCascade${suffix}`,
        `thread:pinCascade${suffix}`,
        `gallery:pinCascade${suffix}`,
    ]
    const pinIds = contentIds.map((_, index) => `pin:pinCascade${suffix}${index}`)

    try {
        await admin.query(`
            CREATE ONLY ${contentIds[0]} SET
                user = ${admin.user.id}, title = "Pinned post", content = "Pinned content";
            CREATE ONLY ${contentIds[1]} SET
                user = ${admin.user.id}, title = "Pinned link", url = "https://example.invalid";
            CREATE ONLY ${contentIds[2]} SET
                user = ${admin.user.id}, content = "Pinned thread";
            CREATE ONLY ${contentIds[3]} SET
                user = ${admin.user.id};
            CREATE ONLY ${pinIds[0]} SET item = ${contentIds[0]}, user = ${admin.user.id};
            CREATE ONLY ${pinIds[1]} SET item = ${contentIds[1]}, user = ${admin.user.id};
            CREATE ONLY ${pinIds[2]} SET item = ${contentIds[2]}, user = ${admin.user.id};
            CREATE ONLY ${pinIds[3]} SET item = ${contentIds[3]}, user = ${admin.user.id};
        `)

        for (let index = 0; index < contentIds.length; index += 1) {
            await admin.query(`DELETE ${contentIds[index]};`)
            const [pins] = await admin.query<{ id: string }[]>(`SELECT id FROM pin WHERE id = ${pinIds[index]};`)
            expect(pins).toHaveLength(0)
        }
    }
    finally {
        for (const id of pinIds) await admin.query(`DELETE ${id};`)
        for (const id of contentIds) await admin.query(`DELETE ${id};`)
    }
})
