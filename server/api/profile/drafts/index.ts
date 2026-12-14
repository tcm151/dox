import { DraftManager } from "@@/server/utils/repos/DraftManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    return await DraftManager.list(auth.id)
})