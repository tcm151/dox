import { UserManager } from "@@/server/utils/repos/UserManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)    
    const body = await readBody<{ username: string }>(event)

    new RequestValidator("UsernameLookup", body)
        .keys(body, ["username"])
        .string(body.username, "username")
        .confirm()

    return await UserManager.isUsernameTaken(body.username, auth.id)
})
