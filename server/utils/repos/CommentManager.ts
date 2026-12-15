import type { Comment, User } from "@@/shared/types"
import type { CreateCommentRequest } from "@@/shared/types/requests"
import { NotificationManager } from "@@/server/utils/repos/NotificationManager"
import { PublicationAccessManager } from "@@/server/utils/repos/PublicationAccessManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export class CommentManager {
    static async create(user: User, body: CreateCommentRequest): Promise<Comment["id"]> {
        await PublicationAccessManager.requireContentAccess(body.context, user)
        await UserSettingsManager.isBlocked(user, [body.context, body.replyTo])

        const { comment, recipient } = await new DatabaseQuery()
            .addSql(`
                LET $moderation = (SELECT * FROM ONLY moderation WHERE subject = $context LIMIT 1);
                IF $moderation.locked != NONE {
                    fn::http(409, "Comments are locked for this discussion.");
                };

                IF record::tb($replyTo) = "comment" {
                    LET $replyLock = (SELECT VALUE locked FROM ONLY moderation WHERE subject = $replyTo LIMIT 1);
                    IF $replyLock != NONE {
                        fn::http(409, "Replies are locked for this comment.");
                    };
                };

                IF $moderation.slowed != NONE {
                    LET $lastSubmission = (
                        SELECT VALUE time
                        FROM ONLY comment
                        WHERE context = $context AND user = $user
                        ORDER BY time DESC
                        LIMIT 1
                    );
                    IF $lastSubmission != NONE AND time::unix($lastSubmission) + $moderation.slowed > time::unix(time::now()) {
                        fn::http(429, "Slow mode is active for this discussion.");
                    };
                };

                LET $recipient = (SELECT VALUE user FROM ONLY $replyTo);

                LET $comment = (
                    CREATE ONLY comment SET
                        user = $user,
                        context = $context,
                        content = $content,
                        tags = $tags,
                        replyTo = $replyTo,
                        votes.positive = [$user]
                );

                RETURN { comment: $comment.id, recipient: $recipient };
            `)
            .addTransaction()
            .addRecord("user", user.id)
            .addRecord("context", body.context)
            .addParameter("content", body.content)
            .addParameter("tags", body.tags ?? [])
            .addRecord("replyTo", body.replyTo)
            .queryValue<{ comment: Comment["id"], recipient: string }>()

        await NotificationManager.send({
            actor: user.id,
            recipient,
            context: comment,
            title: `**${user.name}** replied to you`,
            message: body.content,
        })

        return comment
    }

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
