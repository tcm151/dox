import { AccountManager } from "@@/server/utils/repos/AccountManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { rules } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const body = await readBody<{ id: string, email: string, password: string }>(event)
    new RequestValidator("PasswordReset")
        .fields(body, {
            id: rules.user.passwordResetToken,
            email: rules.user.email,
            password: rules.user.password,
        })
        .confirm()

    await AccountManager.confirmPasswordReset(`passwordReset:${body.id}`, body.email, body.password)
})
