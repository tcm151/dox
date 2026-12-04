import type { Comment } from "@@/shared/types"
import type { CreateCommentRequest } from "@@/shared/types/requests"
import { Validator } from "@@/shared/utils/Validator"
import { NotificationManager } from "@@/server/utils/repos/NotificationManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<CreateCommentRequest>(event)
    new Validator("Comment")
        .optional(body.tags, (v, tags) => {
            v.array(tags, "tags", (v, tag) => {
                v.in(tag, ["nsfw", "spoiler"])
            })
        })
        .confirm()
    if (!body.context) {
        throw createError({ status: 400, message: "A discussion context is required.", statusText: "A discussion context is required." })
    }
    await UserSettingsManager.isBlocked(auth, [body.context, body.replyTo])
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
        .addRecord("user", auth.id)
        .addRecord("context", body.context)
        .addParameter("content", body.content)
        .addParameter("tags", body.tags ?? [])
        .addRecord("replyTo", body.replyTo)
        .queryValue<{ comment: Comment["id"], recipient: string }>()
    
    await NotificationManager.send({
        actor: auth.id,
        recipient,
        context: comment,
        title: `**${auth.name}** replied to you`,
        message: body.content,
    })

    return comment
})