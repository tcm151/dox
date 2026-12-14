import { UserManager } from "@@/server/utils/repos/UserManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)    
    const { username } = await readBody<{ username: string }>(event)

    return await UserManager.isUsernameTaken(username, auth.id)
})
