import { FeedbackManager } from "@@/server/utils/repos/FeedbackManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { authenticateOptionalRequest } from "@@/server/utils/auth"

export default defineEventHandler(async (event) => {
    const allowAnonymous = await FeedbackManager.requireSubmissionEnabled()

    const author = await authenticateOptionalRequest(event)
    if (!author && !allowAnonymous) {
        throw httpError(401, "Authentication is required to submit feedback.")
    }

    const body = await readBody<{ content: string }>(event)

    new RequestValidator("Feedback", body)
        .keys(body, ["content"])
        .string(body.content, "content")
        .notEmpty(body.content, "content")
        .confirm()

    return await FeedbackManager.submit(author?.id, body.content)
})