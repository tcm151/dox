import { FeedbackManager } from "@@/server/utils/repos/FeedbackManager"
import { authenticateOptionalRequest } from "@@/server/utils/auth"

export default defineEventHandler(async (event) => {
    const allowAnonymous = await FeedbackManager.requireSubmissionEnabled()

    const author = await authenticateOptionalRequest(event)
    if (!author && !allowAnonymous) {
        throw httpError(401, "Authentication is required to submit feedback.")
    }

    const { content } = await readBody<{ content: string }>(event)

    return await FeedbackManager.submit(author?.id, content)
})