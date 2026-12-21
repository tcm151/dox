import type { Alert } from "@@/shared/types"
import type { CreateAlertRequest } from "@@/shared/types/requests"
import { AlertManager } from "@@/server/utils/repos/AlertManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<CreateAlertRequest>(event)

    return await AlertManager.remove(auth.id, body.target)
})