import type { Post, User } from "@@/shared/types"
import type { CreatePostRequest } from "@@/shared/types/requests"
import { ModerationManager } from "@@/server/utils/repos/ModerationManager"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export class PostManager {
    static async getDetails(postId: Post["id"]): Promise<Post> {
        return await new DatabaseQuery()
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
    }

    static async publish(user: User, post: CreatePostRequest): Promise<Post["id"]> {
        await SettingsManager.canPublish("posts", post.topics)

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

                RETURN CREATE post SET
                    user = $user,
                    title = $title,
                    content = $content,
                    tags = $tags,
                    replyTo = $replyTo ?? NONE,
                    topics = $topics,
                    images = $images,
                    votes.positive = [$user];
            `)
            .addTransaction()
            .addRecord("user", user.id)
            .addParameter("title", post.title)
            .addParameter("content", post.content)
            .addParameter("tags", post.tags ?? [])
            .addRecord("replyTo", post.replyTo ?? "", true)
            .addRecords("topics", post.topics)
            .addRecords("images", imageIds)
            .queryOne<Pick<Post, "id">>()

        return createdPost.id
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
