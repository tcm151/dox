import { expect } from "vitest"
import type { Content, Page, Publication, Role } from "../../shared/types"
import type { PostPreview } from "../../shared/types/previews"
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
        expect((await admin.query<Role[]>(`SELECT VALUE roles FROM ONLY ${admin.user.id};`))[0]).toContain("author")
        expect(await admin.fetch<Publication>("/api/admin/publication")).toMatchObject({
            id: publication.id,
            name,
            owner: { id: admin.user.id, name: admin.user.name },
        })

        const added = await admin.fetch<Publication>("/api/admin/publication/contributors/add", {
            method: "POST",
            body: { user: member.user.id },
        })
        expect(added.contributors).toContainEqual(expect.objectContaining({ id: member.user.id, name: member.user.name }))
        expect((await admin.query<Role[]>(`SELECT VALUE roles FROM ONLY ${member.user.id};`))[0]).toContain("author")
        contributorPostId = await member.fetch<string>("/api/post/add", {
            method: "POST",
            body: contributorPost,
        })

        const publicPublication = await fetchAnonymous<Pick<Publication, "id" | "name">>("/api/publication")
        expect(publicPublication).toEqual({ id: "publication:main", name })
        expect(publicPublication).not.toHaveProperty("owner")
        const publicPosts = await fetchAnonymous<Page<PostPreview>>("/api/publication/posts?sortBy=new")
        expect(publicPosts.items).toContainEqual(expect.objectContaining({
            id: contributorPostId,
            user: expect.objectContaining({ id: member.user.id, name: member.user.name }),
        }))
        expect(publicPosts.items).not.toContainEqual(expect.objectContaining({ id: personalPostId }))
        const publicPost = await fetchAnonymous<PostPreview>(`/api/post/${contributorPostId.split(":")[1]}`)
        expect(publicPost.user).toMatchObject({ id: member.user.id, name: member.user.name })
        expect(publicPost).not.toHaveProperty("access.publication")

        expectStatus(await admin.fetchRaw("/api/admin/publication/contributors/add", {
            method: "POST",
            body: { user: member.user.id },
        }), 409)
        expectStatus(await admin.fetchRaw("/api/admin/publication/contributors/add", {
            method: "POST",
            body: { user: "user:missing-user" },
        }), 404)
        expectStatus(await admin.fetchRaw("/api/admin/publication/contributors/add", {
            method: "POST",
            body: { user: admin.user.id },
        }), 409)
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

        const disabledSettings = structuredClone(appSettings.original)
        disabledSettings.publications.enabled = false
        expectStatus(await appSettings.update(disabledSettings), 200, "disable publication workflows")
        expectStatus(await admin.fetchRaw("/api/admin/publication/contributors/add", {
            method: "POST",
            body: { user: member.user.id },
        }), 403)
        const publicationAfterDisable = await fetchAnonymous<Pick<Publication, "id" | "name">>("/api/publication")
        expect(publicationAfterDisable).toEqual(publicPublication)
        const postsAfterDisable = await fetchAnonymous<Page<PostPreview>>("/api/publication/posts?sortBy=new")
        expect(postsAfterDisable.items).toContainEqual(expect.objectContaining({ id: contributorPostId }))
    }
    finally {
        if (created || personalPostId) {
            await admin.query(`
                ${contributorPostId ? `DELETE publicationContent WHERE content = ${contributorPostId}; DELETE ${contributorPostId};` : ""}
                ${personalPostId ? `DELETE ${personalPostId};` : ""}
                ${created ? `DELETE publication:main; UPDATE ${admin.user.id} SET roles = array::difference(roles, ["author"]); UPDATE ${member.user.id} SET roles = array::difference(roles, ["author"]);` : ""}
            `)
        }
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
        const excerpt = `Public excerpt ${suffix}`
        const basicPostId = await admin.fetch<string>("/api/post/add", {
            method: "POST",
            body: {
                title: `Paid post ${suffix}`,
                content: `Full paid body ${privateMarker}`,
                tags: ["spoiler"],
                topics: [topicId],
                images: [mediaId],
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

        const postPath = (postId: string) => `/api/post/${postId.split(":")[1]}`
        const anonymousPost = await fetchAnonymous<Content & {
            content: string
            images: unknown[]
            comments: unknown[]
        }>(postPath(basicPostId))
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
            comments: [],
            access: { tier: { name: "Basic", level: 1 }, publicExcerpt: excerpt },
        })
        expect(anonymousPost.score).toBeGreaterThan(0)
        expect(anonymousPost.visits).toBeGreaterThanOrEqual(7)
        expect(anonymousPost.content).not.toContain(privateMarker)
        const anonymousPostResponse = await fetch(postPath(basicPostId))
        expectStatus(anonymousPostResponse, 200)
        expect(anonymousPostResponse.headers.get("cache-control")).toBe("private, no-store")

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
            expect.objectContaining({ description: "Paid post attachment" }),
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
    }
    finally {
        if (commentId) {
            await admin.query(`DELETE notification WHERE context = ${commentId};`)
        }
        if (postIds.length > 0) {
            const ids = `[${postIds.join(", ")}]`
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
