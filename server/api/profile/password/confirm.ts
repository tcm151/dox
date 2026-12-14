import { AccountManager } from "@@/server/utils/repos/AccountManager"

export default defineEventHandler(async (event) => {
    const body = await readBody<{ id: string, email: string, password: string }>(event)
    const valid = useValidation()

    if (!valid.user.email(body.email) || !valid.user.password(body.password)) {
        throw createError({
            status: 400,
            statusText: "Invalid user password reset information."
        })
    }

    await AccountManager.confirmPasswordReset(`passwordReset:${body.id}`, body.email, body.password)
})
