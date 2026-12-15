import { PublicationManager } from "@@/server/utils/repos/PublicationManager"
import { Validator } from "@@/shared/utils/Validator"
import { parseRecordId } from "@@/shared/utils/records"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const input = await readBody<{ user: string }>(event)
    new Validator("Publication contributor")
        .object(input, "body", (v, body) => {
            v.test(body.user, user => typeof user === "string" && parseRecordId(user)?.table === "user", "must be a user record ID", "user")
        })
        .confirm()

    return await new PublicationManager()
        .removeContributor(input.user)
})
