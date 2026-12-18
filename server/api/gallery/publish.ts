import type { PublishGalleryRequest } from "@@/shared/types/requests"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { rules } from "@@/shared/utils/Validator"
import { GalleryManager } from "@@/server/utils/repos/GalleryManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireTrait(auth, "confirmed")

    await GalleryManager.requirePublishingEnabled()
    const body = await readBody<PublishGalleryRequest>(event)

    new RequestValidator("Gallery")
        .fields(body, {
            title: rules.gallery.title,
            description: rules.gallery.description,
        })
        .confirm()

    if (!Array.isArray(body.images) || body.images.length === 0) {
        throw httpError(400, "A gallery must contain at least one image.")
    }

    return await GalleryManager.publish(auth, body)
})