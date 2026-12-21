import type { Comment, User } from "@@/shared/types"
import type { CreateCommentRequest } from "@@/shared/types/requests"
import { NotificationManager } from "@@/server/utils/repos/NotificationManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"
import { PublicationAccessManager } from "@@/server/utils/repos/PublicationAccessManager"

export class CommentManager {
    static async create(user: User, comment: CreateCommentRequest): Promise<Comment["id"]> {
        await PublicationAccessManager.requireContentAccess(comment.context, user)
        await UserSettingsManager.isBlocked(user, [comment.context, comment.replyTo])

        // TODO maybe some of these moderation checks could be extracted to a ModerationManager?
        const { commentId, recipient } = await new DatabaseQuery()
            .addSql(`
                LET $moderation = (
                    SELECT locked, slowed
                    FROM ONLY moderation
                    WHERE subject = $context
                    LIMIT 1
                );
                IF $moderation.locked != NONE {
                    fn::http(409, "Comments are locked for this discussion.");
                };
                IF record::tb($replyTo) = "comment" {
                    LET $replyToLocked = (
                        SELECT VALUE locked
                        FROM ONLY moderation
                        WHERE subject = $replyTo
                        LIMIT 1
                    );
                    IF $replyToLocked != NONE {
                        fn::http(409, "Replies are locked for this comment.");
                    };
                };

                IF $moderation.slowed != NONE {
                    LET $lastSubmission = (
                        SELECT VALUE time
                        FROM ONLY comment
                        WHERE context = $context
                        AND user = $user
                        ORDER BY time DESC
                        LIMIT 1
                    );
                    IF $lastSubmission != NONE AND time::unix($lastSubmission) + $moderation.slowed > time::unix(time::now()) {
                        fn::http(429, "Slow mode is active for this discussion.");
                    };
                };

                LET $comment = (
                    CREATE ONLY comment SET
                        user = $user,
                        context = $context,
                        content = $content,
                        tags = $tags,
                        replyTo = $replyTo,
                        votes.positive = [$user]
                );

                RETURN {
                    commentId: $comment.id,
                    recipient: $replyTo.user
                };
            `)
            .addTransaction()
            .addRecord("user", user.id)
            .addRecord("context", comment.context)
            .addParameter("content", comment.content)
            .addParameter("tags", comment.tags ?? [])
            .addRecord("replyTo", comment.replyTo)
            .queryValue<{ commentId: Comment["id"], recipient: string }>()

        await NotificationManager.send({
            actor: user.id,
            recipient,
            context: commentId,
            title: `**${user.name}** replied to you`,
            message: comment.content,
        })

        return commentId
    }

    // TODO maybe need to invert user check?
    // TODO is it really necessary to type RecordIds not as just string?
    static async edit(commentId: Comment["id"], userId: User["id"], content: string): Promise<Comment["timeEdited"]> {
        const comment = await new DatabaseQuery()
            .addSql(`
                IF $comment.user = $user {
                    RETURN UPDATE $comment SET
                        content = $content,
                        edited = true,
                        timeEdited = time::now()
                }
            `)
            .addRecord("comment", commentId)
            .addRecord("user", userId)
            .addParameter("content", content)
            .queryOne<Pick<Comment, "timeEdited">>()

        return comment.timeEdited
    }

    // TODO need to come up with a consistent pattern for delete result return values
    static async delete(commentId: Comment["id"], userId: User["id"]): Promise<boolean> {
        await new DatabaseQuery()
            .addSql(`
                IF $comment.user != $user AND $user.roles CONTAINSNOT "admin" {
                    fn::http(403, "You are not allowed to do this.");
                };
                LET $replies = (
                    SELECT VALUE id
                    FROM comment
                    WHERE replyTo = $comment
                );
                IF array::len($replies) > 0 {
                    UPDATE $comment SET
                        content = "[deleted]",
                        status = "deleted";
                }
                ELSE {
                    DELETE $comment;
                };
            `)
            .addTransaction()
            .addRecord("comment", commentId)
            .addRecord("user", userId)
            .execute()

        return true
    }
}
