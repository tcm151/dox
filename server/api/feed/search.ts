import type { SearchResult } from "@@/shared/types"
import { Validator } from "@@/shared/utils/Validator"
import { authenticateOptionalRequest } from "@@/server/utils/auth"
import { useFeedPaging } from "@@/server/utils/feedPagination"
import { SettingsManager } from "@@/server/utils/SettingsManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

const MINIMUM_SEARCH_SCORE = 0.5
const SEARCH_TYPES = ["post", "thread", "gallery", "link", "comment"] as const

interface SearchCandidate {
    id: string
    exact: boolean
    score: number
}

let searchQueryQueue = Promise.resolve()

function serializeSearchQuery<T>(query: () => Promise<T>): Promise<T> {
    const result = searchQueryQueue.then(query)
    searchQueryQueue = result.then(() => undefined, () => undefined)
    return result
}

function isValidSearchDate(value: unknown): value is string {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false

    const timestamp = Date.parse(`${value}T00:00:00.000Z`)
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value
}

function nextUtcDay(date: string) {
    const nextDay = new Date(`${date}T00:00:00.000Z`)
    nextDay.setUTCDate(nextDay.getUTCDate() + 1)
    return nextDay.toISOString()
}

export default defineEventHandler(async (event) => {
    await SettingsManager.canViewFeed("search")

    const query = getQuery(event)
    const textQuery = query.text
    const type = typeof query.type === "string" ? query.type : undefined
    const topic = typeof query.topic === "string" ? query.topic : undefined
    const user = typeof query.user === "string" ? query.user.trim() : undefined
    const from = typeof query.from === "string" ? query.from : undefined
    const to = typeof query.to === "string" ? query.to : undefined
    const paging = useFeedPaging(event)

    const validator = new Validator("FeedSearch")
    validator.optional(query.type, (v, value) => {
        v.string(value, "type")
        v.in(value, "type", SEARCH_TYPES)
    })
    validator.optional(query.topic, (v, value) => {
        v.string(value, "topic")
        v.match(value, "topic.id", "topic")
    })
    validator.optional(query.user, (v, value) => v.string(value, "user", { maxLength: 32 }))
    validator.optional(query.from, (v, value) => {
        v.string(value, "from", { minLength: 10, maxLength: 10 })
        v.test(value, isValidSearchDate, "must be a valid YYYY-MM-DD date", "from")
    })
    validator.optional(query.to, (v, value) => {
        v.string(value, "to", { minLength: 10, maxLength: 10 })
        v.test(value, isValidSearchDate, "must be a valid YYYY-MM-DD date", "to")
    })
    if (from && to && isValidSearchDate(from) && isValidSearchDate(to)) {
        validator.test(from, () => from <= to, "must be on or before 'to'", "from")
    }
    validator.confirm()

    if (textQuery !== undefined && typeof textQuery !== "string") {
        return paging.createPage([])
    }

    const text = typeof textQuery === "string" ? textQuery.trim() : ""
    const hasText = text.length > 0
    if (!hasText && !type && !topic && !user && !from && !to) {
        return paging.createPage([])
    }

    const viewer = await authenticateOptionalRequest(event)
    const excluded = await UserSettingsManager.getFilteredTargets(viewer)
    const commonFilters = [
        ...(user ? ["string::contains(string::lowercase(user.name), string::lowercase($user))"] : []),
        ...(from ? ["time >= type::datetime($from)"] : []),
        ...(to ? ["time < type::datetime($to)"] : []),
    ]
    const contentFilters = [
        ...(topic ? ["topics CONTAINS $topic"] : []),
        ...commonFilters,
        ...(excluded.length > 0 ? ["$excluded CONTAINSNONE array::union([user], topics ?? [])"] : []),
    ]
    const commentFilters = [
        ...(hasText ? ["content @1@ $text"] : []),
        "deleted != true",
        'status = "active"',
        'context.status = "active"',
        'context.deleted != true',
        ...(topic ? ["context.topics CONTAINS $topic"] : []),
        ...commonFilters,
        ...(excluded.length > 0 ? ["$excluded CONTAINSNONE array::union([user, context.user], context.topics ?? [])"] : []),
    ]
    const postFilters = [
        ...(hasText ? ["(title @1@ $text OR content @2@ $text)"] : []),
        'status = "active"',
        "deleted != true",
        ...contentFilters,
    ]
    const threadFilters = [
        ...(hasText ? ["content @1@ $text"] : []),
        'status = "active"',
        "deleted != true",
        ...contentFilters,
    ]
    const galleryFilters = [
        ...(hasText ? ["(title @1@ $text OR description @2@ $text)"] : []),
        'status = "active"',
        ...contentFilters,
    ]
    const linkFilters = [
        ...(hasText ? ["(title @1@ $text OR description @2@ $text)"] : []),
        'status = "active"',
        ...contentFilters,
    ]
    const commentSearchFields = hasText
        ? [
            "string::contains(string::lowercase(content), string::lowercase($text)) AS exact",
            "search::score(1) AS score",
        ]
        : ["true AS exact", "0 AS score"]
    const postSearchFields = hasText
        ? [
            "(string::contains(string::lowercase(title), string::lowercase($text)) OR string::contains(string::lowercase(content), string::lowercase($text))) AS exact",
            "(search::score(1) * 2 + search::score(2)) AS score",
        ]
        : ["true AS exact", "0 AS score"]
    const threadSearchFields = hasText
        ? [
            "string::contains(string::lowercase(content), string::lowercase($text)) AS exact",
            "search::score(1) AS score",
        ]
        : ["true AS exact", "0 AS score"]
    const gallerySearchFields = hasText
        ? [
            "(string::contains(string::lowercase(title), string::lowercase($text)) OR string::contains(string::lowercase(description), string::lowercase($text))) AS exact",
            "(search::score(1) * 2 + search::score(2)) AS score",
        ]
        : ["true AS exact", "0 AS score"]
    const linkSearchFields = hasText
        ? [
            "(string::contains(string::lowercase(title), string::lowercase($text)) OR string::contains(string::lowercase(description), string::lowercase($text))) AS exact",
            "(search::score(1) * 2 + search::score(2)) AS score",
        ]
        : ["true AS exact", "0 AS score"]
    const candidateQuery = new DatabaseQuery()
        .addSql(`
            LET $comments = (
                SELECT id, time, ${commentSearchFields.join(",\n                    ")}
                FROM comment
                WHERE ${commentFilters.join("\n                AND ")}
            );

            LET $posts = (
                SELECT id, time, ${postSearchFields.join(",\n                    ")}
                FROM post
                WHERE ${postFilters.join("\n                AND ")}
            );

            LET $threads = (
                SELECT id, time, ${threadSearchFields.join(",\n                    ")}
                FROM thread
                WHERE ${threadFilters.join("\n                AND ")}
            );

            LET $galleries = (
                SELECT id, time, ${gallerySearchFields.join(",\n                    ")}
                FROM gallery
                WHERE ${galleryFilters.join("\n                AND ")}
            );

            LET $links = (
                SELECT id, time, ${linkSearchFields.join(",\n                    ")}
                FROM link
                WHERE ${linkFilters.join("\n                AND ")}
            );

            RETURN SELECT id, time, exact, score FROM $posts, $threads, $galleries, $links, $comments
                WHERE ($type IS NULL OR record::tb(id) = $type)
                AND (exact = true OR score >= $minimumScore)
                ORDER BY exact DESC, score DESC, time DESC, id ASC
                LIMIT $limit
                START $offset;
        `)
        .addTransaction()
        .addParameter("text", text)
        .addParameter("type", type ?? null)
        .addParameter("user", user || null)
        .addParameter("from", from ? `${from}T00:00:00.000Z` : null)
        .addParameter("to", to ? nextUtcDay(to) : null)
        .addParameter("minimumScore", MINIMUM_SEARCH_SCORE)
        .addRecord("topic", topic ? `topic:${topic}` : null)
        .addRecords("excluded", excluded)
        .addParameter("limit", paging.limit)
        .addParameter("offset", paging.offset)
    const candidates = await serializeSearchQuery(() => candidateQuery.queryAll<SearchCandidate>())

    return await paging.createPage(candidates, async (selected) => {
        if (selected.length === 0) return []

        const selectedIds = selected.map(candidate => candidate.id)
        const getIds = (table: typeof SEARCH_TYPES[number]) =>
            selectedIds.filter(id => id.startsWith(`${table}:`))

        const postIds = getIds("post")
        const threadIds = getIds("thread")
        const galleryIds = getIds("gallery")
        const linkIds = getIds("link")
        const commentIds = getIds("comment")
        const [posts, threads, galleries, links, comments] = await Promise.all([
            postIds.length === 0 ? Promise.resolve<SearchResult[]>([]) : new DatabaseQuery()
                .addSql(`
                    SELECT id, user.{id, name, roles}, title, string::slice(content, 0, 1024) AS content, tags, time, edited, timeEdited, score,
                        replyTo.{id, title, tags}, topics, comments, votes, status, images.{id, url}, visits, moderation
                    FROM post
                    WHERE id IN $ids
                `)
                .addRecords("ids", postIds)
                .queryAll<SearchResult>(),
            threadIds.length === 0 ? Promise.resolve<SearchResult[]>([]) : new DatabaseQuery()
                .addSql(`
                    SELECT id, user.{id, name, roles}, content, tags, time, topics, replies, votes, score,
                        edited, timeEdited, visits, images.{id, url},
                        (SELECT locked, slowed FROM ONLY moderation WHERE subject = $parent.id LIMIT 1) AS moderation
                    FROM thread
                    WHERE id IN $ids
                `)
                .addRecords("ids", threadIds)
                .queryAll<SearchResult>(),
            galleryIds.length === 0 ? Promise.resolve<SearchResult[]>([]) : new DatabaseQuery()
                .addSql(`
                    SELECT id, user.{id, name, roles}, title, description, tags, time,
                        topics, images.{id, url}, votes, score, visits, status, moderation
                    FROM gallery
                    WHERE id IN $ids
                `)
                .addRecords("ids", galleryIds)
                .queryAll<SearchResult>(),
            linkIds.length === 0 ? Promise.resolve<SearchResult[]>([]) : new DatabaseQuery()
                .addSql(`
                    SELECT id, user.{id, name, roles}, title, url, description, preview, tags, time,
                        topics, comments, votes, score, status, edited, timeEdited, visits, moderation
                    FROM link
                    WHERE id IN $ids
                `)
                .addRecords("ids", linkIds)
                .queryAll<SearchResult>(),
            commentIds.length === 0 ? Promise.resolve<SearchResult[]>([]) : new DatabaseQuery()
                .addSql(`
                    SELECT id, user.{id, name, roles}, context.{id, title, description, url, tags}, moderation,
                        content, time, edited, deleted, status, timeEdited, votes, score
                    FROM comment
                    WHERE id IN $ids
                `)
                .addRecords("ids", commentIds)
                .queryAll<SearchResult>(),
        ])

        const hydrated = new Map<string, SearchResult>()
        for (const item of [...posts, ...threads, ...galleries, ...links, ...comments]) {
            hydrated.set(item.id, item)
        }

        return selected.flatMap((candidate) => {
            const item = hydrated.get(candidate.id)
            return item ? [{
                ...item,
                search: { exact: candidate.exact, score: candidate.score },
            }] : []
        })
    })
})