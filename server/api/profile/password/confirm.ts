import { AccountManager } from "@@/server/utils/repos/AccountManager"
import { rules, Validator } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const body = await readBody<{ id: string, email: string, password: string }>(event)
    const validation = new Validator("PasswordReset")
        .fields(body, {
            email: rules.user.email,
            password: rules.user.password,
        })

    if (!validation.isValid()) {
        throw createError({
            status: 400,
            statusText: "Invalid user password reset information."
        })
    }

    await AccountManager.confirmPasswordReset(`passwordReset:${body.id}`, body.email, body.password)
})
