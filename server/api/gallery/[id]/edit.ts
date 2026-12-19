import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { rules } from "@@/shared/utils/Validator"
import { GalleryManager } from "@@/server/utils/repos/GalleryManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")
    const body = await readBody<{ description: string }>(event)

    new RequestValidator("Gallery", body)
        .keys(body, ["description"])
        .match(body.description, rules.gallery.description, "description")
        .confirm()

    return await GalleryManager.editDescription(`gallery:${id}`, auth.id, body.description)
})