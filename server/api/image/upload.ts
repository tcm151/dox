import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { rules } from "@@/shared/utils/Validator"
import { MediaManager } from "@@/server/utils/repos/MediaManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireTrait(auth, "confirmed")

    const { linked } = getQuery<{ linked?: string }>(event)
    const media = await processMedia(event, "image")

    new RequestValidator("Image")
        .optional(linked, (v, target) => v.regex(target, /^(user|topic):[\w-]+$/, "linked"))
        .optional(media.description, rules.image.description, "description")
        .confirm()
    
    return await MediaManager.uploadImage(auth, media, linked)
})