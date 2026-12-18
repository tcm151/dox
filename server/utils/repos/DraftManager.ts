import type { Draft, User } from "@@/shared/types"
import type { CreateDraftRequest, UpdateDraftRequest } from "@@/shared/types/requests"
import { RequestValidator } from "./RequestValidator"
import { recordIdRule, rules } from "@@/shared/utils/Validator"

const draftTypes = ["post", "link", "thread", "gallery", "recording"] as const

const draftFields: Record<Draft["type"], readonly string[]> = {
    post: ["type", "title", "content", "tags", "replyTo", "topics", "images", "requiredTier", "publicExcerpt"],
    link: ["type", "title", "description", "url", "tags", "topics"],
    thread: ["type", "content", "tags", "topics", "images", "quote"],
    gallery: ["type", "title", "description", "tags", "topics", "images"],
    recording: ["type", "title", "description", "tags", "topics", "media"],
}

export class DraftManager {
    static async list(userId: User["id"]): Promise<Draft[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT *
                FROM draft
                WHERE user = $user
                ORDER BY time DESC
            `)
            .addRecord("user", userId)
            .queryAll<Draft>()
    }

    static async get(draftId: Draft["id"], userId: User["id"]): Promise<Draft> {
        return await new DatabaseQuery()
            .addSql(`
                IF !record::exists($draft) {
                    fn::http(404, "Draft not found.");
                };
                IF $draft.user != $user {
                    fn::http(403, "You are not allowed to do this.");
                };
                RETURN $draft.*;
            `)
            .addTransaction()
            .addRecord("draft", draftId)
            .addRecord("user", userId)
            .queryValue<Draft>()
    }

    static async update(draftId: Draft["id"], userId: User["id"], draft: UpdateDraftRequest): Promise<Draft> {
        const type = this.validate(draft)

        return await new DatabaseQuery()
            .addSql(`
                IF !record::exists($draft) {
                    fn::http(404, "Draft not found.");
                };
                IF $draft.user != $user.id {
                    fn::http(403, "You are not allowed to do this.");
                };
                IF $draft.type != $type {
                    fn::http(400, "A draft's content type cannot be changed.");
                };

                FOR $image IN $images {
                    IF !record::exists($image) {
                        fn::http(403, "You are not allowed to attach these images.");
                    };
                    IF $image.category != "image" OR $image.status != "active" OR $image.linked != NONE {
                        fn::http(403, "You are not allowed to attach these images.");
                    };
                    IF $image.user != $user {
                        LET $publishedGalleries = (
                            SELECT VALUE id
                            FROM gallery
                            WHERE status = "active" AND images CONTAINS $image
                        );
                        IF array::len($publishedGalleries) = 0 {
                            fn::http(403, "You are not allowed to attach these images.");
                        };
                    };
                };
                IF $media != NONE {
                    IF !record::exists($media) OR $media.category != "audio" OR $media.user != $user {
                        fn::http(403, "You are not allowed to attach this audio.");
                    };
                };

                RETURN UPDATE $draft SET
                    title = $title,
                    content = $content,
                    url = $url,
                    description = $description,
                    requiredTier = $requiredTier,
                    publicExcerpt = $publicExcerpt,
                    quote = $quote,
                    tags = $tags,
                    topics = $topics,
                    replyTo = $replyTo,
                    images = $images,
                    media = $media,
                    time = time::now();
            `)
            .addTransaction()
            .addRecord("draft", draftId)
            .addRecord("user", userId)
            .addParameter("type", type)
            .addParameter("title", draft.title)
            .addParameter("content", draft.content)
            .addParameter("url", draft.url)
            .addParameter("description", draft.description)
            .addRecord("requiredTier", draft.requiredTier, true)
            .addParameter("publicExcerpt", draft.publicExcerpt)
            .addRecord("quote", draft.quote, true)
            .addParameter("tags", draft.tags ?? [])
            .addRecord("replyTo", draft.replyTo, true)
            .addRecords("topics", draft.topics)
            .addRecords("images", draft.images ?? [])
            .addRecord("media", draft.media, true)
            .queryOne<Draft>()
    }

    static async delete(draftId: Draft["id"], userId: User["id"]): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF $draft.user != $user.id {
                    fn::http(403, "You are not allowed to do this.");
                }
                ELSE {
                    DELETE $draft;
                };
            `)
            .addRecord("draft", draftId)
            .addRecord("user", userId)
            .execute()
    }

    static async create(userId: string, draft: CreateDraftRequest): Promise<Draft> {
        const type = this.validate(draft)

        return await new DatabaseQuery()
            .addSql(`
                FOR $image IN $images {
                    IF !record::exists($image) {
                        fn::http(403, "You are not allowed to attach these images.");
                    };
                    IF $image.category != "image" OR $image.status != "active" OR $image.linked != NONE {
                        fn::http(403, "You are not allowed to attach these images.");
                    };
                    IF $image.user != $user {
                        LET $publishedGalleries = (
                            SELECT VALUE id
                            FROM gallery
                            WHERE status = "active" AND images CONTAINS $image
                        );
                        IF array::len($publishedGalleries) = 0 {
                            fn::http(403, "You are not allowed to attach these images.");
                        };
                    };
                };
                IF $media != NONE {
                    IF !record::exists($media) OR $media.category != "audio" OR $media.user != $user {
                        fn::http(403, "You are not allowed to attach this audio.");
                    };
                };

                RETURN CREATE draft SET
                    user = $user,
                    type = $type,
                    title = $title,
                    content = $content,
                    url = $url,
                    description = $description,
                    requiredTier = $requiredTier,
                    publicExcerpt = $publicExcerpt,
                    quote = $quote,
                    tags = $tags,
                    replyTo = $replyTo,
                    topics = $topics,
                    images = $images,
                    media = $media;
            `)
            .addTransaction()
            .addRecord("user", userId)
            .addParameter("type", type)
            .addParameter("title", draft.title)
            .addParameter("content", draft.content)
            .addParameter("url", draft.url)
            .addParameter("description", draft.description)
            .addRecord("requiredTier", draft.requiredTier, true)
            .addParameter("publicExcerpt", draft.publicExcerpt)
            .addRecord("quote", draft.quote, true)
            .addParameter("tags", draft.tags ?? [])
            .addRecord("replyTo", draft.replyTo, true)
            .addRecords("topics", draft.topics)
            .addRecords("images", draft.images ?? [])
            .addRecord("media", draft.media, true)
            .queryOne<Draft>()
    }

    private static validate(draft: CreateDraftRequest): Draft["type"] {
        new RequestValidator("Draft")
            .object(draft, "body", (v, body) => {
                const type = draftTypes.find(candidate => candidate === body.type) ?? "post"
                v.optional(body.type, (v, t) => v.in(t, "type", draftTypes))
                v.keys(body, draftFields[type])
                v.optional(body.title, rules.draft.title, "title")
                v.optional(body.content, rules.string, "content")
                v.optional(body.url, rules.draft.url, "url")
                v.optional(body.description, rules.draft.description, "description")
                v.optional(body.requiredTier, recordIdRule("subscriptionTier"), "requiredTier")
                v.optional(body.publicExcerpt, rules.string, "publicExcerpt")
                v.require(body.publicExcerpt === undefined || body.requiredTier !== undefined, "requires a membership tier", "publicExcerpt")
                v.optional(body.quote, recordIdRule("thread"), "quote")
                v.optional(body.replyTo, recordIdRule("post"), "replyTo")
                v.array(body.topics, "topics", recordIdRule("topic"))
                v.optional(body.tags, rules.content.tags, "tags")
                v.optional(body.images, rules.draft.images, "images")
                v.optional(body.media, rules.record.media, "media")
            })
            .confirm()
        return draft.type ?? "post"
    }
}
