import type { RecordingPreview } from "@@/shared/types/previews"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"
import { authenticateOptionalRequest } from "@@/server/utils/auth"
import { useFeedPaging } from "@@/server/utils/feedPagination"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export default defineEventHandler(async (event) => {
    const settings = await SettingsManager.canViewFeed("audio")

    const paging = useFeedPaging(event)
    const viewer = await authenticateOptionalRequest(event)
    const excluded = await UserSettingsManager.getFilteredTargets(viewer)

    const candidates = await new DatabaseQuery()
        .addSql(`
            SELECT id, id AS sourceId, user.{id, name, roles},
                title, description, topics, votes, time, status, visits, score, tags, edited, timeEdited, moderation,
                fn::sort_hot(score, time, time::now(), $hotWindow) AS hot
            FROM recording
            WHERE status = "active"
            AND ($excluded.len() = 0 OR $excluded CONTAINSNONE array::union([user], topics ?? []))
            ORDER BY ${paging.orderBy}
            LIMIT $limit
            START $offset
        `)
        .addRecords("excluded", excluded)
        .addParameter("hotWindow", settings.feeds.hot.window)
        .addParameter("limit", paging.limit)
        .addParameter("offset", paging.offset)
        .queryAll<RecordingPreview & { sourceId: string, hot: number }>()

    return paging.createPage(candidates.map(({ sourceId, hot, ...recording }) => recording))
})