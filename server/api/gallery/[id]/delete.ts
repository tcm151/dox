import { GalleryManager } from "@@/server/utils/repos/GalleryManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")

    await GalleryManager.delete(`gallery:${id}`, auth.id)

    return true
})