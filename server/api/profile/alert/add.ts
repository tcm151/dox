import type { Alert } from "@@/shared/types"
import type { CreateAlertRequest } from "@@/shared/types/requests"
import { AlertManager } from "@@/server/utils/repos/AlertManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<CreateAlertRequest>(event)

    new RequestValidator("AddAlert")
        .keys(body, ["target"])
        .recordId(body.target, "target", ["user", "topic", "publication"])
        .confirm()

    return await AlertManager.add(auth.id, body)
})