import type { Thread } from "@@/shared/types"
import { NotificationManager } from "@@/server/utils/repos/NotificationManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)

    const { id } = event.context.params!
    let thread = await readBody<Thread>(event)

    await UserSettingsManager.isBlocked(auth, thread.topics ?? [])

    const { quote, recipient } = await new DatabaseQuery()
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
        .addRecord('user', auth.id)
        .addParameter('content', thread.content)
        .addParameter('tags', thread.tags ?? [])
        .addRecords('topics', thread.topics ?? [])
        .addRecord('quote', `thread:${id}`)
        .queryValue<{ quote: Thread["id"], recipient: string }>()

    await NotificationManager.send({
        actor: auth.id,
        recipient,
        context: quote,
        title: `**${auth.name}** quoted you`,
        message: thread.content,
    })

    return quote
})