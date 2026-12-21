import { AlertManager } from "@@/server/utils/repos/AlertManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)

    return await AlertManager.getUserAlerts(auth.id)
})