import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { UserManager } from "@@/server/utils/repos/UserManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<{ photo: string }>(event)

    new RequestValidator("ProfilePhoto", body)
        .keys(body, ["photo"])
        .recordId(body.photo, "photo", "media")
        .confirm()

    await UserManager.updatePhoto(auth.id, body.photo)
    return true
})
