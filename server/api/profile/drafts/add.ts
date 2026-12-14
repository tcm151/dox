import type { CreateDraftRequest } from "@@/shared/types/requests"
import { DraftManager } from "@@/server/utils/repos/DraftManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const draft = await readBody<CreateDraftRequest>(event)

    return await DraftManager.create(auth.id, draft)
})