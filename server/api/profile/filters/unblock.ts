import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<{ target: string }>(event)

    new RequestValidator("ContentFilter", body)
        .keys(body, ["target"])
        .recordId(body.target, "target")
        .confirm()

    return await UserSettingsManager.unblock(auth.id, body.target)
})
