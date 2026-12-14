import { GalleryManager } from "@@/server/utils/repos/GalleryManager"

export default defineEventHandler(async (event) => {
    const query = getQuery<{ sortBy: string }>(event)
    const id = requireParameter(event, "id")

    const gallery = await GalleryManager.getDetails(`gallery:${id}`)

    gallery.comments = sortList(gallery.comments, query.sortBy)
    return gallery
})