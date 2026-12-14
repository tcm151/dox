import type { UpdateDraftRequest } from "@@/shared/types/requests"
import { DraftManager } from "@@/server/utils/repos/DraftManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const draft = await readBody<UpdateDraftRequest>(event)
    const id = requireParameter(event, "id")

    return await DraftManager.update(`draft:${id}`, auth.id, draft)
})