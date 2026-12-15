import type { Post, User } from "@@/shared/types"
import type { CreatePostRequest } from "@@/shared/types/requests"
import type { H3Event } from "h3"
import { ModerationManager } from "@@/server/utils/repos/ModerationManager"
import { PublicationAccessManager } from "@@/server/utils/repos/PublicationAccessManager"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export class PostManager {
    static async getDetails(postId: Post["id"], viewer?: User, event?: H3Event): Promise<Post> {
        const post = await new DatabaseQuery()
            .addSql(`
                SELECT id, user.{id, name, roles}, title, content, tags, time, score,
                replyTo.{id, title, tags}, topics, votes, status, edited, timeEdited, visits,
                images.{id, url, description}, moderation,
                (
                    SELECT id, time, user.{id, name, roles}, context,
                        replyTo, content, tags, votes, score, edited, status, timeEdited, moderation
                    FROM $post.comments
                    ORDER BY time DESC
                ) AS comments
                FROM $post
            `)
            .addRecord("post", postId)
            .queryOne<Post>()

        return await PublicationAccessManager.applyContentAccess(post, viewer, event)
    }

    static async publish(user: User, post: CreatePostRequest): Promise<Post["id"]> {
        const settings = await SettingsManager.canPublish("posts", post.topics)
        const publicationMode = settings.publications.enabled
        if (publicationMode && post.replyTo) {
            throw httpError(403, "Use comments or community threads to discuss publication posts.")
        }
        if (!publicationMode && (post.requiredTier !== undefined || post.publicExcerpt !== undefined)) {
            throw httpError(409, "Membership access settings require publication mode.")
        }

        const imageIds = post.images ?? []
        if (imageIds.length > 0 && !await SettingsManager.canAttachImages("posts")) {
            throw httpError(403, "Image attachments to posts and replies are disabled.")
        }

        await UserSettingsManager.isBlocked(user, post.topics)
        await ModerationManager.checkTopicCooldown(user.id, post.topics)

        const createdPost = await new DatabaseQuery()
            .addSql(`
                LET $unavailableTopics = (
                    SELECT VALUE id
                    FROM topic
                    WHERE id IN $topics AND status != "active"
                );
                IF $unavailableTopics.len() > 0 {
                    fn::http(409, "Locked topics cannot be assigned to new content.");
                };

                IF $publicationMode {
                    IF !record::exists(publication:main) {
                        fn::http(409, "The publication must be configured before posts can be published.");
                    };
                    IF $user.roles CONTAINSNOT "author"
                        OR ($user != publication:main.owner AND publication:main.contributors CONTAINSNOT $user) {
                        fn::http(403, "Only publication authors can publish posts.");
                    };
                    IF $requiredTier != NONE AND (
                        !record::exists($requiredTier) OR record::tb($requiredTier) != "subscriptionTier"
                    ) {
                        fn::http(400, "The required membership tier does not exist.");
                    };
                    IF $publicExcerpt != NONE AND $requiredTier = NONE {
                        fn::http(400, "A public excerpt requires a membership tier.");
                    };
                };

                FOR $image IN $images {
                    IF $image.category != "image" OR $image.status != "active" {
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

                LET $createdPost = (
                    CREATE ONLY post SET
                        user = $user,
                        title = $title,
                        content = $content,
                        tags = $tags,
                        replyTo = $replyTo ?? NONE,
                        topics = $topics,
                        images = $images,
                        votes.positive = [$user]
                );

                IF $publicationMode {
                    CREATE ONLY publicationContent SET
                        publication = publication:main,
                        content = $createdPost.id,
                        requiredTier = $requiredTier ?? NONE,
                        publicExcerpt = $publicExcerpt ?? NONE;
                };

                RETURN $createdPost.id;
            `)
            .addTransaction()
            .addRecord("user", user.id)
            .addParameter("title", post.title)
            .addParameter("content", post.content)
            .addParameter("tags", post.tags ?? [])
            .addRecord("replyTo", post.replyTo, true)
            .addRecord("requiredTier", post.requiredTier, true)
            .addParameter("publicExcerpt", post.publicExcerpt)
            .addParameter("publicationMode", publicationMode)
            .addRecords("topics", post.topics)
            .addRecords("images", imageIds)
            .queryValue<Post["id"]>()

        return createdPost
    }

    static async edit(postId: Post["id"], userId: User["id"], content: string): Promise<Pick<Post, "content" | "edited" | "timeEdited">> {
        return await new DatabaseQuery()
            .addSql(`
                IF $post.user = $user {
                    RETURN UPDATE $post SET
                        content = $content,
                        edited = true,
                        timeEdited = time::now();
                }
                ELSE {
                    fn::http(403, "You are not the author of this post.");
                }
            `)
            .addRecord("post", postId)
            .addRecord("user", userId)
            .addParameter("content", content)
            .queryOne<Pick<Post, "content" | "edited" | "timeEdited">>()
    }

    static async delete(postId: Post["id"], userId: User["id"]): Promise<unknown[][]> {
        return await new DatabaseQuery()
            .addSql(`
                IF $post.user != $user AND $user.roles CONTAINSNOT "admin" {
                    fn::http(403, "You are not allowed to do this.");
                };
                LET $topics = $post.topics;
                IF array::len($post.comments) > 0 {
                    UPDATE $post SET
                        content = "[deleted]",
                        status = "deleted",
                        topics = [];
                }
                ELSE {
                    FOR $image IN $post.images {
                        IF $image.category = "image" AND $image.user = $post.user AND $image.status = "active" {
                            LET $usages = (
                                SELECT VALUE id
                                FROM post, thread, draft, gallery
                                WHERE images CONTAINS $image
                                AND id != $post.id
                            );
                            IF array::len($usages) = 0 {
                                LET $deletedImage = (
                                    DELETE ONLY $image RETURN BEFORE
                                );
                                IF $deletedImage != NONE {
                                    UPDATE $post.user SET
                                        tokens += $deletedImage.tokens;
                                    CREATE type::record("mediaTrash", $deletedImage.id) SET
                                        type = "image",
                                        extension = $deletedImage.type;
                                };
                            };
                        };
                    };
                    DELETE $post;
                };
                FOR $topic IN $topics {
                    IF record::exists($topic) {
                        IF $topic.posts.len() = 0 AND $topic.threads.len() = 0 AND $topic.galleries.len() = 0 {
                            DELETE $topic;
                        };
                    };
                };
            `)
            .addTransaction()
            .addRecord("post", postId)
            .addRecord("user", userId)
            .execute<unknown>()
    }
}
