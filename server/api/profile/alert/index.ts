import type { Alert } from "@@/shared/types"
import { AlertManager } from "@@/server/utils/repos/AlertManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)

    return await AlertManager.getUserTargets(auth.id)
})