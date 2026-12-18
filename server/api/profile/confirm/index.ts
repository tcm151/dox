import { AccountManager } from "@@/server/utils/repos/AccountManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const body = await readBody<{ id: string }>(event)

    new RequestValidator("AccountConfirmation", body)
        .keys(body, ["id"])
        .recordId(body.id, "id", "accountConfirmation")
        .confirm()

    return await AccountManager.confirmEmail(body.id)
})
