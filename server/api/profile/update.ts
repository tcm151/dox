import type { User } from "@@/shared/types"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { rules } from "@@/shared/utils/Validator"
import { UserManager } from "@@/server/utils/repos/UserManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const user = await readBody<Pick<User, "name" | "link" | "description">>(event)

    new RequestValidator("ProfileUpdate", user)
        .match(user.name, rules.user.name, "name")
        .optional(user.link, rules.string, "link")
        .optional(user.description, rules.user.description, "description")
        .confirm()

    return await UserManager.updateProfile(auth.id, user)
})