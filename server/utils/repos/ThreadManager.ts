import type { Thread, User } from "@@/shared/types"
import type { CreateThreadRequest } from "@@/shared/types/requests"
import { ModerationManager } from "@@/server/utils/repos/ModerationManager"
import { NotificationManager } from "@@/server/utils/repos/NotificationManager"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"
import { THREAD_DISPLAY_LIMIT } from "@@/server/utils/thread"

export class ThreadManager {
    static async getDetails(threadId: Thread["id"]): Promise<Thread> {
        return await new DatabaseQuery()
            .addSql(`
                LET $thread = (
                    SELECT id, user.{id, name, roles}, content, tags, time,
                        quote.{id, user.{id, name, roles}, content, tags, time, replies, topics, votes, score, status, visits},
                        replyTo, topics, images.{id, url, description},
                    status, edited, timeEdited, visits, votes, score, moderation
                    FROM ONLY $thread
                );
                IF $thread = NONE {
                    fn::http(404, "Thread not found.");
                };

                LET $ancestors = fn::thread_ancestors($thread.id, $displayLimit);
                LET $replyRows = (
                    SELECT id, user.{id, name, roles}, content, tags, time, edited, timeEdited, visits, votes, score, status,
                        replyTo, moderation, replies
                    FROM thread
                    WHERE replyTo = $thread.id
                    ORDER BY score DESC, id ASC
                );
                LET $replies = fn::thread_replies($replyRows, $displayLimit);
                RETURN object::extend($thread, {
                    ancestors: $ancestors,
                    quotes: (SELECT VALUE id FROM thread WHERE quote = $thread.id),
                    replies: $replies
                });
            `)
            .addTransaction()
            .addRecord("thread", threadId)
            .addParameter("displayLimit", THREAD_DISPLAY_LIMIT)
            .queryValue<Thread>()
    }

    static async publish(user: User, thread: CreateThreadRequest): Promise<Thread["id"]> {
        await SettingsManager.canPublish("threads", thread.topics)

        const imageIds = thread.images ?? []
        if (imageIds.length > 0) {
            const settings = await SettingsManager.get()
            if (!settings.media.images.enabled || !settings.media.images.attachments.threads) {
                throw httpError(403, "Image attachments to threads are disabled.")
            }
            if (imageIds.length > settings.media.images.attachments.threadLimit) {
                throw httpError(400, `Threads can have at most ${settings.media.images.attachments.threadLimit} images.`)
            }
        }

        await UserSettingsManager.isBlocked(user, thread.topics)
        await ModerationManager.checkTopicCooldown(user.id, thread.topics)

        const createdThread = await new DatabaseQuery()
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

                RETURN CREATE thread SET
                    user = $user,
                    content = $content,
                    tags = $tags,
                    topics = $topics,
                    images = $images,
                    votes.positive = [$user];
            `)
            .addTransaction()
            .addRecord("user", user.id)
            .addParameter("content", thread.content)
            .addParameter("tags", thread.tags ?? [])
            .addRecords("topics", thread.topics)
            .addRecords("images", imageIds)
            .queryOne<Pick<Thread, "id">>()

        return createdThread.id
    }

    static async edit(threadId: Thread["id"], userId: User["id"], content: string): Promise<Thread> {
        return await new DatabaseQuery()
            .addSql(`
                IF $thread.user = $user {
                    RETURN UPDATE $thread SET
                        content = $content,
                        edited = true,
                        timeEdited = time::now();
                }
                ELSE {
                    fn::http(403, "You are not the author of this thread.");
                }
            `)
            .addRecord("thread", threadId)
            .addRecord("user", userId)
            .addParameter("content", content)
            .queryOne<Thread>()
    }

    static async delete(threadId: Thread["id"], userId: User["id"]): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF $thread.user != $user AND $user.roles CONTAINSNOT "admin" {
                    fn::http(403, "You are not allowed to do this.");
                };
                LET $topics = $thread.topics;
                IF array::len($thread.replies) > 0 || $thread.replyTo != NONE || $thread.quote != NONE {
                    UPDATE $thread SET
                        content = "[deleted]",
                        status = "deleted",
                        topics = [];
                }
                ELSE {
                    DELETE $thread;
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
            .addRecord("thread", threadId)
            .addRecord("user", userId)
            .execute()
    }

    static async reply(user: User, parentId: Thread["id"], reply: Pick<Thread, "content" | "tags">): Promise<Thread["id"]> {
        await SettingsManager.canContinueThreadDiscussion()
        await UserSettingsManager.isBlocked(user, parentId)

        const { reply: replyId, recipient } = await new DatabaseQuery()
            .addSql(`
                LET $replyTarget = (SELECT id, user FROM ONLY $replyTo);
                IF $replyTarget = NONE {
                    fn::http(404, "Thread not found.");
                };
                LET $replyModeration = (SELECT * FROM ONLY moderation WHERE subject = $replyTo LIMIT 1);
                IF $replyModeration.locked != NONE {
                    fn::http(409, "Replies are locked for this thread.");
                };

                IF $replyModeration.slowed != NONE {
                    LET $lastSubmission = (
                        SELECT VALUE time
                        FROM ONLY thread
                        WHERE user = $user
                        AND replyTo = $replyTo
                        ORDER BY time DESC
                        LIMIT 1
                    );
                    IF $lastSubmission != NONE AND time::unix($lastSubmission) + $replyModeration.slowed > time::unix(time::now()) {
                        fn::http(429, "Slow mode is active for this thread.");
                    };
                };

                LET $reply = (
                    CREATE ONLY thread SET
                        user = $user,
                        content = $content,
                        tags = $tags,
                        replyTo = $replyTo,
                        votes.positive = [$user]
                );
                RETURN { reply: $reply.id, recipient: $replyTarget.user };
            `)
            .addTransaction()
            .addRecord("user", user.id)
            .addRecord("replyTo", parentId)
            .addParameter("content", reply.content)
            .addParameter("tags", reply.tags ?? [])
            .queryValue<{ reply: Thread["id"], recipient: string }>()

        await NotificationManager.send({
            actor: user.id,
            recipient,
            context: replyId,
            title: `**${user.name}** replied to you`,
            message: reply.content,
        })

        return replyId
    }

    static async quote(user: User, targetId: Thread["id"], quote: Thread): Promise<Thread["id"]> {
        await SettingsManager.canContinueThreadDiscussion()
        await UserSettingsManager.isBlocked(user, quote.topics ?? [])

        const { quote: quoteId, recipient } = await new DatabaseQuery()
            .addSql(`
                LET $locked = (SELECT VALUE locked FROM ONLY moderation WHERE subject = $quote LIMIT 1);
                IF $locked != NONE {
                    fn::http(409, "This thread is locked and cannot be quoted.");
                };

                LET $recipient = $quote.user;
                LET $quoted = (
                    CREATE ONLY thread SET
                        user = $user,
                        content = $content,
                        tags = $tags,
                        topics = $topics,
                        quote = $quote,
                        votes.positive = [$user]
                );

                RETURN { quote: $quoted.id, recipient: $recipient };
            `)
            .addTransaction()
            .addRecord("user", user.id)
            .addParameter("content", quote.content)
            .addParameter("tags", quote.tags ?? [])
            .addRecords("topics", quote.topics ?? [])
            .addRecord("quote", targetId)
            .queryValue<{ quote: Thread["id"], recipient: string }>()

        await NotificationManager.send({
            actor: user.id,
            recipient,
            context: quoteId,
            title: `**${user.name}** quoted you`,
            message: quote.content,
        })

        return quoteId
    }
}
