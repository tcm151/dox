import type { Page, Sortable } from "@@/shared/types"
import { getQuery, type H3Event } from "h3"
import { authenticateOptionalRequest } from "@@/server/utils/auth"
import { PublicationAccessManager } from "@@/server/utils/repos/PublicationAccessManager"

type FeedSort = "new" | "hot" | "top"

const DEFAULT_PAGE_SIZE = 20
const MAX_PAGE_SIZE = 50
const MAX_PAGE_OFFSET = 5_000_000

const FEED_FIELDS = [
    "id",
    "user.{id, name, roles}",
    "title",
    `string::slice(content ?? "", 0, 1024) AS content`,
    "tags",
    "time",
    "edited",
    "timeEdited",
    "replyTo.{id, title, tags}",
    "topics",
    "comments",
    "votes",
    "moderation",
    "score",
    "status",
    "images.{id, url, description}",
    "visits",
    "quote.{id, content, tags, time, images.{id, url, description}, replies, topics, votes, visits, status, user.{id, name, roles}}",
    "replies",
    "type",
    "tokens",
    "url",
    "preview",
    "description",
    "photo",
    "rules",
    "posts",
    "links",
    "threads",
    "galleries",
    "followers",
    "moderators",
    "firstUsed",
]

export function useFeedPaging(event: H3Event, defaultSortBy: FeedSort = "hot") {
    function getPageWindow(requestedSize: unknown, requestedOffset: unknown) {
        const parsedSize = typeof requestedSize === "string" && requestedSize.trim() !== ""
            ? Number(requestedSize)
            : Number.NaN
        const pageSize = Number.isFinite(parsedSize)
            ? Math.max(1, Math.min(MAX_PAGE_SIZE, Math.trunc(parsedSize)))
            : DEFAULT_PAGE_SIZE

        return {
            pageSize,
            offset: Math.max(0, Math.min(MAX_PAGE_OFFSET, Math.trunc(Number(requestedOffset) || 0))),
        }
    }

    const query = getQuery(event)
    const sortBy: FeedSort = query.sortBy === "new" || query.sortBy === "hot" || query.sortBy === "top"
        ? query.sortBy
        : defaultSortBy
    const orderBy = {
        new: "time DESC, sourceId ASC",
        hot: "hot DESC, time DESC, sourceId ASC",
        top: "score DESC, time DESC, sourceId ASC",
    }[sortBy]
    const { pageSize, offset } = getPageWindow(query.pageSize, query.offset)

    function selectPage<T>(candidates: T[]) {
        return {
            items: candidates.slice(0, pageSize),
            more: candidates.length > pageSize,
        }
    }

    function createPage<T>(candidates: T[]): Promise<Page<T>>
    function createPage<C, T>(candidates: C[], hydrate: (candidates: C[]) => Promise<T[]>): Promise<Page<T>>
    async function createPage<C, T>(candidates: C[], hydrate?: (candidates: C[]) => Promise<T[]>): Promise<Page<C> | Page<T>> {
        const selected = selectPage(candidates)
        if (hydrate) {
            return {
                items: await hydrate(selected.items),
                pageSize,
                offset,
                more: selected.more,
            }
        }

        return {
            items: selected.items,
            pageSize,
            offset,
            more: selected.more,
        }
    }

    async function hydrate<T extends Sortable>(sourceIds: string[]): Promise<T[]> {
        if (sourceIds.length === 0) return []

        const items = await new DatabaseQuery()
            .addSql(`
                SELECT ${FEED_FIELDS.join(", ")}
                FROM $ids
            `)
            .addRecords("ids", sourceIds)
            .queryAll<T>()

        const viewer = await authenticateOptionalRequest(event)
        const accessedItems = await PublicationAccessManager.applyContentAccessToFeedItems(items, viewer, event)

        const itemsById = new Map<string, T>()
        for (const item of accessedItems) itemsById.set(item.id, item)

        return sourceIds.flatMap(id => {
            const item = itemsById.get(id)
            return item ? [item] : []
        })
    }

    return {
        sortBy,
        orderBy,
        pageSize,
        offset,
        limit: pageSize + 1,
        createPage,
        hydrate,
    }
}
