import type { Recording } from "@@/shared/types"
import { Validator } from "@@/shared/utils/Validator"
import { RecordingManager } from "@@/server/utils/repos/RecordingManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<{ title: string, description: string }>(event)
    const id = requireParameter(event, "id")

    new Validator("Recording")
        .string(body.title, "title", { minLength: 4, maxLength: 128 })
        .string(body.description, "description", { maxLength: 256 })
        .confirm()

    return await RecordingManager.edit(`recording:${id}`, auth.id, body)
})
