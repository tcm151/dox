import type { Post } from "@@/shared/types"

export default defineEventHandler(async (event) => {
    let query = getQuery<{ sortBy: string }>(event)
    const { id } = event.context.params!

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
        .addRecord("post", `post:${id}`)
        .queryOne<Post>()

    post.comments = sortList(post.comments, query.sortBy)
    return post
})