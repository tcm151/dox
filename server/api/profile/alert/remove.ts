import type { CreateAlertRequest } from "@@/shared/types/requests"
import { AlertManager } from "@@/server/utils/repos/AlertManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<CreateAlertRequest>(event)

    new RequestValidator("RemoveAlert", body)
        .keys(body, ["target"])
        .recordId(body.target, "target", ["user", "topic", "publication"])
        .confirm()

    return await AlertManager.remove(auth.id, body.target)
})