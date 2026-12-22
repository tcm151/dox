import { setResponseHeader, type H3Event } from "h3"
import type { Content, Post, User } from "@@/shared/types"
import { SubscriptionManager } from "@@/server/utils/payments/SubscriptionManager"
import { MediaManager } from "@@/server/utils/repos/MediaManager"

type ContentAccessDetails = NonNullable<Content["access"]>

interface ContentAccess {
    locked: boolean
    access: ContentAccessDetails
}

interface ContentAccessRecord {
    id: string
    user: string
    access: ContentAccessDetails
}

export class PublicationAccessManager {
    static async requireContentAccess(contentId: string, viewer: User): Promise<void> {
        const access = await PublicationAccessManager.getContentAccess([contentId], viewer)
        if (access.get(contentId)?.locked) {
            throw httpError(403, "A membership is required to interact with this publication content.")
        }
    }

    static async getRestrictedContentIds(viewer?: User, event?: H3Event): Promise<string[]> {
        const content = await new DatabaseQuery()
            .addSql(`
                SELECT id, user, access
                FROM post, link, gallery, recording
                WHERE access.tier != NONE
            `)
            .queryAll<ContentAccessRecord>()

        const access = await PublicationAccessManager.resolveContentAccess(content, viewer, event)
        return [...access].filter(([, a]) => a.locked).map(([id]) => id)
    }

    static async applyContentAccess<T extends Content>(content: T, viewer?: User, event?: H3Event): Promise<T> {
        const [item] = await PublicationAccessManager.applyContentAccessToItems([content], viewer, event)
        if (item === undefined) throw new Error("Publication access projection returned no content.")
        return item
    }

    static async applyContentAccessToItems<T extends { id: string }>(items: T[], viewer?: User, event?: H3Event): Promise<T[]> {
        const ids = [...new Set(items.map(item => item.id))]
        const [access, images] = await Promise.all([
            PublicationAccessManager.getContentAccess(ids, viewer, event),
            MediaManager.getPostPreviewImages(ids.filter(id => id.startsWith("post:"))),
        ])
        const previews = new Map<string, NonNullable<Post["previewImage"]>>()
        for (const { id, imageId } of images) {
            const postId = extractId(id)
            if (!postId) throw new Error(`Invalid post ID for preview image: ${id}`)
            previews.set(id, { id: imageId, url: `/cdn/post/${encodeURIComponent(postId)}/preview-image` })
        }
        return items.map(item => {
            const redacted = PublicationAccessManager.redactContent(item, access.get(item.id))
            const previewImage = previews.get(item.id)
            return previewImage ? { ...redacted, previewImage } : redacted
        })
    }

    static async applyContentAccessToFeedItems<T extends { id: string }>(items: T[], viewer?: User, event?: H3Event): Promise<T[]> {
        return await PublicationAccessManager.applyContentAccessToItems(items, viewer, event)
    }

    static async requireMediaAccess(event: H3Event, mediaId: string, viewer?: User): Promise<void> {
        const contentIds = await new DatabaseQuery()
            .addSql(`
                SELECT VALUE id
                FROM post, thread, gallery, recording, user, topic
                WHERE images CONTAINS $media
                OR media = $media
                OR photo = $media
            `)
            .addRecord("media", mediaId)
            .queryAll<string>()

        if (contentIds.length === 0) return

        const access = await PublicationAccessManager.getContentAccess(contentIds, viewer, event)
        if (contentIds.some(contentId => access.get(contentId)?.locked !== true)) return

        throw httpError(404, "Image not found.")
    }

    private static async getContentAccess(contentIds: string[], viewer?: User, event?: H3Event): Promise<Map<string, ContentAccess>> {
        const uniqueContentIds = [...new Set(contentIds)]
        if (uniqueContentIds.length === 0) return new Map()

        const content = await new DatabaseQuery()
            .addSql(`
                SELECT id, user, access.{tier.{name, level}, publicExcerpt}
                FROM $contentIds
                WHERE record::tb(id) IN ["post", "link", "gallery", "recording"]
                AND access.tier != NONE
            `)
            .addRecords("contentIds", uniqueContentIds)
            .queryAll<ContentAccessRecord>()

        return PublicationAccessManager.resolveContentAccess(content, viewer, event)
    }

    private static redactContent<T extends { id: string }>(content: T, access: ContentAccess | undefined): T {
        if (!access) return content

        const redacted = Object.assign({}, content, { access: access.access })
        if (!access.locked) return redacted

        switch (content.id.split(":")[0]) {
            case "post":
                Object.assign(redacted, { content: "", images: [], comments: [], replyTo: undefined })
                break
            case "link":
                Object.assign(redacted, { url: "", description: "", preview: {}, comments: [] })
                break
            case "recording":
                Object.assign(redacted, { description: "", media: undefined, comments: [] })
                break
            case "gallery":
                Object.assign(redacted, { description: "", images: [], comments: [] })
                break
        }

        return redacted
    }

    private static async resolveContentAccess(content: ContentAccessRecord[], viewer?: User, event?: H3Event): Promise<Map<string, ContentAccess>> {
        if (content.length === 0) return new Map()
        if (event) setResponseHeader(event, "Cache-Control", "private, no-store")

        const isAdmin = viewer?.roles.includes("admin") ?? false
        let isManager = false
        if (viewer && !isAdmin) {
            isManager = await new DatabaseQuery()
                .addSql(`
                    SELECT VALUE owner = $viewer OR contributors CONTAINS $viewer
                    FROM ONLY publication:main
                `)
                .addRecord("viewer", viewer.id)
                .queryOptional<boolean>() ?? false
        }

        let membershipTierLevel: number | undefined
        if (viewer && !isAdmin && !isManager && content.some(item => item.user !== viewer.id)) {
            const membershipTier = await new SubscriptionManager().getActiveMembershipTier(viewer.id)
            membershipTierLevel = membershipTier?.level
        }

        const access = new Map<string, ContentAccess>()
        for (const item of content) {
            const hasAccess = viewer !== undefined && (
                isAdmin || isManager || item.user === viewer.id
                || (membershipTierLevel !== undefined && membershipTierLevel >= item.access.tier.level)
            )
            access.set(item.id, {
                locked: !hasAccess,
                access: item.access,
            })
        }

        return access
    }
}
