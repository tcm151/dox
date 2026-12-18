import type { PublishGalleryRequest } from "@@/shared/types/requests"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { arrayRule, optionalRule, recordIdRule, rules } from "@@/shared/utils/Validator"
import { GalleryManager } from "@@/server/utils/repos/GalleryManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireTrait(auth, "confirmed")

    await GalleryManager.requirePublishingEnabled()
    const body = await readBody<PublishGalleryRequest>(event)

    new RequestValidator("Gallery")
        .fields(body, {
            images: arrayRule(rules.record.media, { minLength: 1 }),
            title: rules.gallery.title,
            description: rules.gallery.description,
            topics: arrayRule(recordIdRule("topic")),
            tags: optionalRule(rules.content.tags),
        })
        .confirm()

    return await GalleryManager.publish(auth, body)
})