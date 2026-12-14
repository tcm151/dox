import { AccountManager } from "@@/server/utils/repos/AccountManager"

export default defineEventHandler(async (event) => {
    const { id } = await readBody<{ id: string }>(event)
    const resetId = `passwordReset:${id}`

    if (typeof id !== "string" || !id || parseRecordId(resetId)?.table !== "passwordReset") {
        throw httpError(400, "Invalid reset request.")
    }

    setResponseHeader(event, "Cache-Control", "no-store")

    return await AccountManager.getPasswordResetEmail(resetId)
})
