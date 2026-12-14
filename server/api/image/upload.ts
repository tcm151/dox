import { Validator } from "@@/shared/utils/Validator"
import { MediaManager } from "@@/server/utils/repos/MediaManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireTrait(auth, "confirmed")

    const media = await processMedia(event, "image")

    new Validator("Image")
        .optional(media.description, (v, description) => v.string(description, "description", { maxLength: 256 }))
        .confirm()
    
    return await MediaManager.uploadImage(auth, media)
})