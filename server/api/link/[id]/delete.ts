import { LinkManager } from "@@/server/utils/repos/LinkManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")

    await LinkManager.delete(`link:${id}`, auth.id)

    return true
})