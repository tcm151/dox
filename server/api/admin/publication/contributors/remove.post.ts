import { PublicationManager } from "@@/server/utils/repos/PublicationManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const input = await readBody<{ user: string }>(event)
    new RequestValidator("Publication contributor")
        .object(input, "body", (v, body) => {
            v.recordId(body.user, "user", "user")
        })
        .confirm()

    return await new PublicationManager()
        .removeContributor(input.user)
})
