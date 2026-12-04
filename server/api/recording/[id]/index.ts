import type { Recording, SortType } from "@@/shared/types"

export default defineEventHandler(async (event) => {
    const query = getQuery<{ sortBy: SortType }>(event)
    const { id } = event.context.params!

    const recording = await new DatabaseQuery()
        .addSql(`
            SELECT id, user.{id, name, roles}, media.{id, user.{id, name, roles}, category, type, name, url, time, tokens, votes, score, status, description, visits},
                title, description, topics, votes, time, status, visits, score, tags, edited, timeEdited, moderation,
                (
                    SELECT id, time, user.{id, name, roles}, context,
                        replyTo, content, tags, votes, score, edited, status, timeEdited, moderation
                    FROM $recording.comments
                    ORDER BY time DESC
                ) AS comments
            FROM $recording
        `)
        .addRecord("recording", `recording:${id}`)
        .queryOne<Recording>()

    recording.comments = sortList(recording.comments, query.sortBy)
    return recording
})