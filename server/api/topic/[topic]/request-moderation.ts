import { requireTrait } from "~~/shared/utils/traits"
import { ModerationManager } from "@@/server/utils/repos/ModerationManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireTrait(auth, "confirmed")
    
    const topic = requireParameter(event, "topic")

    await ModerationManager.requestModeration(`topic:${topic}`, auth.id)
})