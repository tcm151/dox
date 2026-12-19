import { UserManager } from "@@/server/utils/repos/UserManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)

    await UserManager.clearPhoto(auth.id)
    return true
})
