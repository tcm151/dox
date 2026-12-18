import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { EngagementManager } from "@@/server/utils/repos/EngagementManager"

export default defineEventHandler(async (event) => {
    const awarder = await authenticateRequest(event)
    await SettingsManager.canUseTokens()

    const table = requireParameter(event, "table")
    const id = requireParameter(event, "id")
    const targetId = `${table}:${id}`

    new RequestValidator("Award")
        .recordId(targetId, "target")
        .confirm()

    return await EngagementManager.award(targetId, awarder)
})
