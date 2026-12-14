import { AccountManager } from "@@/server/utils/repos/AccountManager"


export default defineEventHandler(async (event) => {
    const { id } = await readBody<{ id: string }>(event)
    await AccountManager.requestPasswordReset(id)

    return {
        message: "If an account with the provided email or username exists, you may receive a password reset email."
    }
})
