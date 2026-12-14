import type { UpdateTopicRequest } from "@@/shared/types/requests"
import { Validator } from "@@/shared/utils/Validator"
import { TopicManager } from "@@/server/utils/repos/TopicManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])
    
    const topic = requireParameter(event, "topic")
    const body = await readBody<UpdateTopicRequest>(event)

    new Validator("TopicSettings")
        .string(body.description, "description")
        .object(body.moderation, "moderation", (v, moderation) => {
            v.integer(moderation.maxPostInterval, "maxPostInterval", { min: 0, max: 3600 })
            v.integer(moderation.priorityReportThreshold, "priorityReportThreshold", { min: 1, max: 100 })
        })
        .string(body.rules, "rules")
        .confirm()

    return await TopicManager.updateSettings(`topic:${topic}`, auth.id, body)
})