import { EngagementManager } from "@@/server/utils/repos/EngagementManager"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    await SettingsManager.canVote("misleading")
    const id = requireParameter(event, "id")

    return await EngagementManager.voteMisleading(id, auth.id)
})
