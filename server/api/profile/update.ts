import type { User } from "@@/shared/types"
import { Validator } from "@@/shared/utils/Validator"
import { UserManager } from "@@/server/utils/repos/UserManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const user = await readBody<Pick<User, "name" | "link" | "description">>(event)

    new Validator("ProfileUpdate")
        .match(user.name, "user.name", "name")
        .optional(user.link, (v, value) => v.string(value, "link"))
        .optional(user.description, (v, value) => v.string(value, "description"))
        .confirm()

    return await UserManager.updateProfile(auth.id, user)
})