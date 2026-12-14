import type { SortType } from "@@/shared/types"
import { RecordingManager } from "@@/server/utils/repos/RecordingManager"

export default defineEventHandler(async (event) => {
    const query = getQuery<{ sortBy: SortType }>(event)
    const id = requireParameter(event, "id")

    const recording = await RecordingManager.getDetails(`recording:${id}`)

    recording.comments = sortList(recording.comments, query.sortBy)
    return recording
})