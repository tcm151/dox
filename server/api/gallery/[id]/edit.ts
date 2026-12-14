import { Validator } from "@@/shared/utils/Validator"
import { GalleryManager } from "@@/server/utils/repos/GalleryManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")
    const body = await readBody<{ description: string }>(event)

    new Validator("Gallery")
        .string(body.description, "description", { maxLength: 256 })
        .confirm()

    return await GalleryManager.editDescription(`gallery:${id}`, auth.id, body.description)
})