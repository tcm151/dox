import { authenticateOptionalRequest } from "@@/server/utils/auth"
import { useFeedPaging } from "@@/server/utils/feedPagination"
import { PublicationManager } from "@@/server/utils/repos/PublicationManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export default defineEventHandler(async (event) => {
    const paging = useFeedPaging(event)
    const publication = await new PublicationManager().getDetails()
    if (!publication) return paging.createPage([])

    const viewer = await authenticateOptionalRequest(event)
    const excluded = await UserSettingsManager.getFilteredTargets(viewer)

    const candidates = await new DatabaseQuery()
        .addSql(`
            SELECT sourceId, fn::sort_hot(score, time, time::now()) AS hot
            FROM discover
            WHERE record::tb(sourceId) = "post"
            AND sourceId IN (
                SELECT VALUE content
                FROM publicationContent
                WHERE publication = $publication
            )
            AND ($excluded.len() = 0 OR $excluded CONTAINSNONE array::union([user], topics ?? []))
            ORDER BY ${paging.orderBy}
            LIMIT $limit
            START $offset
        `)
        .addRecord("publication", publication.id)
        .addRecords("excluded", excluded)
        .addParameter("limit", paging.limit)
        .addParameter("offset", paging.offset)
        .queryAll<{ sourceId: string }>()

    return await paging.createPage(candidates, selected =>
        paging.hydrate<PostPreview>(selected.map(candidate => candidate.sourceId)),
    )
})
