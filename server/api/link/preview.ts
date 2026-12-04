import { Validator } from "@@/shared/utils/Validator"
import { linkPreviewManager, UnsafeLinkPreviewTarget } from "@@/server/utils/LinkPreviewManager"

export default defineEventHandler(async (event) => {
    await authenticateRequest(event)
    const request = await readBody<{ url: string }>(event)

    new Validator("LinkPreview")
        .url(request.url, "url", { maxLength: 2048 })
        .confirm()

    try {
        return await linkPreviewManager.get(request.url)
    }
    catch (error) {
        if (error instanceof UnsafeLinkPreviewTarget) {
            throw createError({ status: 400, message: error.message, statusText: error.message })
        }
        return {}
    }
})