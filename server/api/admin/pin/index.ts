import type { Pin } from "@@/shared/types"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    return await new DatabaseQuery()
        .addSql(`
            SELECT id,
                item.{ id, user.{id, name, roles}, title, content, tags, time, visits, score, votes,
                    replyTo.{id, title, tags}, topics, comments, images.{id, url, description}, status, edited, timeEdited, moderation.{locked, slowed},
                    description, url, preview, quote.{id, content, tags, time, replies, topics, votes, visits, status, user.{id, name, roles}},
                    quotes, replies, ancestors, chain },
                IF record::tb(item) = "post" THEN string::slice(item.content ?? "", 0, 1024) ELSE item.content END AS item.content,
                scope, topic, user.{id, name, roles}, active, time
            FROM pin
        `)
        .queryAll<Pin>()
})