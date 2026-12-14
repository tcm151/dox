import type { Topic } from "@@/shared/types"
import { authenticateOptionalRequest } from "@@/server/utils/auth"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"
import { useFeedPaging } from "@@/server/utils/feedPagination"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export default defineEventHandler(async (event) => {
    await SettingsManager.canViewFeed("topics")
    const settings = await SettingsManager.get()

    const paging = useFeedPaging(event)
    const viewer = await authenticateOptionalRequest(event)
    const excluded = await UserSettingsManager.getFilteredTargets(viewer)

    const orderBy = {
        new: "unused ASC, time DESC, firstUsed DESC, sourceId ASC",
        hot: "unused ASC, recentCount DESC, time DESC, firstUsed DESC, sourceId ASC",
        top: "top DESC, sourceId ASC",
    }[paging.sortBy]

    const candidates = await new DatabaseQuery()
        .addSql(`
            SELECT sourceId, time, firstUsed, activeCount, recentCount, top
            FROM (
                SELECT id AS sourceId, score, firstUsed,
                    time::max(usages) AS time,
                    array::len(usages) AS activeCount,
                    array::len(array::filter(usages, |$t| time::unix($t) >= time::unix(time::now()) - $recency * 3600)) AS recentCount,
                    score + array::len(usages) AS top,
                    array::len(usages) = 0 AS unused
                FROM (
                    SELECT id, score, firstUsed, (SELECT VALUE time FROM discover WHERE topics CONTAINS $parent.id) AS usages
                    FROM topic
                )
            )
            WHERE ($excluded.len() = 0 OR $excluded CONTAINSNONE [sourceId])
            ORDER BY ${orderBy}
            LIMIT $limit
            START $offset
        `)
        .addRecords("excluded", excluded)
        .addParameter("recency", settings.feeds.hot.recency)
        .addParameter("limit", paging.limit)
        .addParameter("offset", paging.offset)
        .queryAll<{ sourceId: string }>()

    return await paging.createPage(candidates, selected =>
        paging.hydrate<Topic>(selected.map(candidate => candidate.sourceId)),
    )
})