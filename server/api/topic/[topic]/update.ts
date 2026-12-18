import type { UpdateTopicRequest } from "@@/shared/types/requests"
import { rules } from "@@/shared/utils/Validator"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { TopicManager } from "@@/server/utils/repos/TopicManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])
    
    const topic = requireParameter(event, "topic")
    const body = await readBody<UpdateTopicRequest>(event)

    new RequestValidator("TopicSettings", body)
        .string(body.description, "description")
        .fields(body.moderation, {
            maxPostInterval: rules.topic.maxPostInterval,
            priorityReportThreshold: rules.topic.priorityReportThreshold,
        }, "moderation")
        .string(body.rules, "rules")
        .confirm()

    return await TopicManager.updateSettings(`topic:${topic}`, auth.id, body)
})