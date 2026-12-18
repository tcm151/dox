import { AccountManager } from "@@/server/utils/repos/AccountManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { rules } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const user = await authenticateRequest(event)
    const body = await readBody<{ password: string, confirmation: string }>(event)

    new RequestValidator("AccountDelete")
        .fields(body, {
            password: rules.string,
            confirmation: rules.string,
        })
        .confirm()

    return await AccountManager.deleteAccount(user.id, body.password, body.confirmation)
})
