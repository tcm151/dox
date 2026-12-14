import { MediaManager } from "@@/server/utils/repos/MediaManager"

export default defineEventHandler(async (event) => {
    const id = requireParameter(event, "id")

    return await MediaManager.getImageDetails(id)
})