import { RecordingManager } from "@@/server/utils/RecordingManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const { id } = event.context.params!

    return await RecordingManager.remove(`recording:${id}`, auth.id)
})
