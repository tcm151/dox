import { getCommentDiscussionPath } from "@@/shared/utils/recordContext"

export default defineEventHandler(async (event) => {
    const id = requireParameter(event, "id")
    const comment = await new DatabaseQuery()
        .addSql(`
            SELECT context
            FROM $comment
        `)
        .addRecord("comment", `comment:${id}`)
        .queryOne<{ context: string }>()

    const destination = getCommentDiscussionPath(comment.context, `comment:${id}`)
    if (!destination) {
        throw httpError(404, "The discussion for this comment could not be found.")
    }

    return sendRedirect(event, destination, 302)
})
