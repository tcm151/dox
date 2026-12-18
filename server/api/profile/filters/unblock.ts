import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"
import { rules } from "@@/shared/utils/Validator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<{ target: string }>(event)

    new RequestValidator("ContentFilter")
        .string(body.target, "target")
        .match(body.target, rules.record.id, "target")
        .confirm()

    return await UserSettingsManager.unblock(auth.id, body.target)
})
