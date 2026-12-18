import type { Recording } from "@@/shared/types"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { rules } from "@@/shared/utils/Validator"
import { RecordingManager } from "@@/server/utils/repos/RecordingManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const body = await readBody<Pick<Recording, "title" | "description">>(event)
    const id = requireParameter(event, "id")

    new RequestValidator("Recording")
        .fields(body, {
            title: rules.recording.title,
            description: rules.recording.description,
        })
        .confirm()

    return await RecordingManager.edit(`recording:${id}`, auth.id, body)
})
