import type { UpdateTopicRequest } from "@@/shared/types/requests"
import { objectRule, rules } from "@@/shared/utils/Validator"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { TopicManager } from "@@/server/utils/repos/TopicManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, ["moderator", "admin"])
    
    const topic = requireParameter(event, "topic")
    const body = await readBody<UpdateTopicRequest>(event)

    new RequestValidator("TopicSettings")
        .fields(body, {
            description: rules.topic.description,
            moderation: objectRule({
                maxPostInterval: rules.topic.maxPostInterval,
                priorityReportThreshold: rules.topic.priorityReportThreshold,
            }),
            rules: rules.topic.rules,
        })
        .confirm()

    return await TopicManager.updateSettings(`topic:${topic}`, auth.id, body)
})