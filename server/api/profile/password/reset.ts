import { AccountManager } from "@@/server/utils/repos/AccountManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { textRule } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const body = await readBody<{ id: string }>(event)

    new RequestValidator("PasswordResetRequest", body)
        .keys(body, ["id"])
        .match(body.id, textRule({ minLength: 1 }), "id")
        .confirm()

    await AccountManager.requestPasswordReset(body.id)

    return {
        message: "If an account with the provided email or username exists, you may receive a password reset email."
    }
})
