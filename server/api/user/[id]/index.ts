import { authenticateOptionalRequest } from "@@/server/utils/auth"
import { UserManager } from "@@/server/utils/repos/UserManager"

export default defineEventHandler(async (event) => {
    const id = requireParameter(event, "id")
    const viewer = await authenticateOptionalRequest(event)
    return await UserManager.getPublicProfile(`user:${id}`, viewer)
})