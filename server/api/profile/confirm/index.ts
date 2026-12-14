import { parseRecordId } from "@@/shared/utils/records"
import { AccountManager } from "@@/server/utils/repos/AccountManager"

export default defineEventHandler(async (event) => {
    const body = await readBody<{ id: string }>(event)
    const id = body?.id
    const record = typeof id === "string" ? parseRecordId(id) : undefined

    if (record?.table !== "accountConfirmation") {
        throw httpError(400, "Invalid confirmation token.")
    }

    return await AccountManager.confirmEmail(id)
})
