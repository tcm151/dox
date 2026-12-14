import { LinkManager } from "@@/server/utils/repos/LinkManager"

export default defineEventHandler(async (event) => {
    const query = getQuery<{ sortBy: string }>(event)
    const id = requireParameter(event, "id")

    const link = await LinkManager.getDetails(`link:${id}`)

    link.comments = sortList(link.comments, query.sortBy)
    return link
})