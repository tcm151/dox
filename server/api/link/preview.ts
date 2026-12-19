import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { linkPreviewManager, UnsafeLinkPreviewTarget } from "@@/server/utils/repos/LinkPreviewManager"
import { rules } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    await authenticateRequest(event)
    const request = await readBody<{ url: string }>(event)

    new RequestValidator("LinkPreview", request)
        .keys(request, ["url"])
        .match(request.url, rules.link.url, "url")
        .confirm()

    try {
        return await linkPreviewManager.get(request.url)
    }
    catch (error) {
        if (error instanceof UnsafeLinkPreviewTarget) {
            throw httpError(400, error.message)
        }
        return {}
    }
})