import type { UpdateProfileRequest } from "@@/shared/types/requests"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { optionalRule, rules } from "@@/shared/utils/Validator"
import { UserManager } from "@@/server/utils/repos/UserManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<UpdateProfileRequest>(event)

    new RequestValidator("ProfileUpdate")
        .fields(body, {
            name: rules.user.name,
            link: optionalRule(rules.string),
            description: optionalRule(rules.user.description),
        })
        .confirm()

    return await UserManager.updateProfile(auth.id, body)
})