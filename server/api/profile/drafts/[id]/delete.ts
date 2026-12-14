import { DraftManager } from "@@/server/utils/repos/DraftManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")

    await DraftManager.delete(`draft:${id}`, auth.id)

    return true
})