import { GalleryManager } from "@@/server/utils/repos/GalleryManager"
import { authenticateOptionalRequest } from "@@/server/utils/auth"

export default defineEventHandler(async (event) => {
    const viewer = await authenticateOptionalRequest(event)
    const query = getQuery<{ sortBy: string }>(event)
    const id = requireParameter(event, "id")

    const gallery = await GalleryManager.getDetails(`gallery:${id}`, viewer, event)

    gallery.comments = sortList(gallery.comments, query.sortBy)
    return gallery
})