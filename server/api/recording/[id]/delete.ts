import { RecordingManager } from "@@/server/utils/repos/RecordingManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")

    return await RecordingManager.remove(`recording:${id}`, auth.id)
})
