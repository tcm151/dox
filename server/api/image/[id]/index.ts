import { MediaManager } from "@@/server/utils/repos/MediaManager"
import { PublicationAccessManager } from "@@/server/utils/repos/PublicationAccessManager"
import { authenticateOptionalRequest } from "@@/server/utils/auth"

export default defineEventHandler(async (event) => {
    const id = requireParameter(event, "id")
    const viewer = await authenticateOptionalRequest(event, { allowCookie: true })
    await PublicationAccessManager.requireMediaAccess(event, `media:${id}`, viewer)

    return await MediaManager.getImageDetails(id)
})