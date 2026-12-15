import { LinkManager } from "@@/server/utils/repos/LinkManager"
import { authenticateOptionalRequest } from "@@/server/utils/auth"

export default defineEventHandler(async (event) => {
    const viewer = await authenticateOptionalRequest(event)
    const query = getQuery<{ sortBy: string }>(event)
    const id = requireParameter(event, "id")

    const link = await LinkManager.getDetails(`link:${id}`, viewer, event)

    link.comments = sortList(link.comments, query.sortBy)
    return link
})