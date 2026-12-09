import { Validator } from "@@/shared/utils/Validator"
import { EngagementManager } from "@@/server/utils/EngagementManager"

export default defineEventHandler(async (event) => {
    const awarder = await authenticateRequest(event)
    await SettingsManager.canUseTokens()

    const { table, id } = event.context.params!
    const targetId = `${table}:${id}`

    new Validator("Award")
        .recordId(targetId, "target")
        .confirm()

    return await EngagementManager.award(targetId, awarder)
})
