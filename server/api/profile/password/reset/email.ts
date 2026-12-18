import { AccountManager } from "@@/server/utils/repos/AccountManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { rules } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const body = await readBody<{ id: string }>(event)

    new RequestValidator("PasswordResetEmail", body)
        .keys(body, ["id"])
        .match(body.id, rules.user.passwordResetToken, "id")
        .confirm()

    setResponseHeader(event, "Cache-Control", "no-store")

    return await AccountManager.getPasswordResetEmail(`passwordReset:${body.id}`)
})
