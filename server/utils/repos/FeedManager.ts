import type { FeedPage, SavedFeed, SavedFeedInput, SavedFeedListItem, Sortable, User } from "@@/shared/types"
import { parseRecordId } from "@@/shared/utils/records"
import { Validator } from "@@/shared/utils/Validator"
import type { H3Event } from "h3"
import { useFeedPaging } from "@@/server/utils/feedPagination"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export class FeedManager {
    static async list(author: string): Promise<SavedFeedListItem[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, name, description, users.{id, name}, topics, types, mode, sort
                FROM feed
                WHERE author = $author
                ORDER BY time DESC
            `)
            .addRecord("author", author)
            .queryAll<SavedFeedListItem>()
    }

    static async get(author: string, id: string): Promise<SavedFeed> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT *
                FROM feed
                WHERE id = $feed
                AND author = $author
                LIMIT 1
            `)
            .addRecord("feed", `feed:${id}`)
            .addRecord("author", author)
            .queryOne<SavedFeed>()
    }

    static async items(viewer: User, id: string, event: H3Event): Promise<FeedPage<Sortable>> {
        const feed = await this.get(viewer.id, id)
        const paging = useFeedPaging(event, feed.sort)
        const conditions = [
            ...(feed.users.length > 0 ? ["user IN $users"] : []),
            ...(feed.topics.length > 0 ? ["topics CONTAINSANY $topics"] : []),
            ...(feed.types.length > 0 ? ["record::tb(sourceId) IN $types"] : []),
        ]

        if (conditions.length === 0) {
            throw createError({ statusCode: 400, statusMessage: "A saved feed must include at least one filter." })
        }

        const excluded = await UserSettingsManager.getFilteredTargets(viewer)
        const filter = conditions.join(feed.mode === "any" ? " OR " : " AND ")
        const candidates = await new DatabaseQuery()
            .addSql(`
                SELECT sourceId, time, score, fn::sort_hot(score, time, time::now()) AS hot
                FROM discover
                WHERE (${filter})
                AND ($excluded.len() = 0 OR $excluded CONTAINSNONE array::union([user], topics ?? []))
                ORDER BY ${paging.orderBy}
                LIMIT $limit
                START $offset
            `)
            .addRecords("users", feed.users)
            .addRecords("topics", feed.topics)
            .addParameter("types", feed.types)
            .addRecords("excluded", excluded)
            .addParameter("limit", paging.limit)
            .addParameter("offset", paging.offset)
            .queryAll<{ sourceId: string }>()

        return await paging.createPage(candidates, selected =>
            paging.hydrate<Sortable>(selected.map(candidate => candidate.sourceId)),
        )
    }

    static async create(author: string, input: SavedFeedInput): Promise<SavedFeed> {
        this.validate(input)

        return await new DatabaseQuery()
            .addSql(`
                FOR $selectedUser IN $users {
                    IF !record::exists($selectedUser) {
                        fn::http(400, "A selected user does not exist.");
                    };
                };
                FOR $selectedTopic IN $topics {
                    IF !record::exists($selectedTopic) {
                        fn::http(400, "A selected topic does not exist.");
                    };
                };

                RETURN CREATE feed SET
                    author = $author,
                    name = $name,
                    description = $description,
                    users = $users,
                    topics = $topics,
                    types = $types,
                    mode = $mode,
                    sort = $sort;
            `)
            .addTransaction()
            .addRecord("author", author)
            .addRecords("users", input.users)
            .addRecords("topics", input.topics)
            .addParameter("name", input.name.trim())
            .addParameter("description", input.description.trim())
            .addParameter("types", input.types)
            .addParameter("mode", input.mode)
            .addParameter("sort", input.sort)
            .queryOne<SavedFeed>()
    }

    static async update(author: string, id: string, input: SavedFeedInput): Promise<SavedFeed> {
        this.validate(input)

        return await new DatabaseQuery()
            .addSql(`
                FOR $selectedUser IN $users {
                    IF !record::exists($selectedUser) {
                        fn::http(400, "A selected user does not exist.");
                    };
                };
                FOR $selectedTopic IN $topics {
                    IF !record::exists($selectedTopic) {
                        fn::http(400, "A selected topic does not exist.");
                    };
                };

                UPDATE feed SET
                    name = $name,
                    description = $description,
                    users = $users,
                    topics = $topics,
                    types = $types,
                    mode = $mode,
                    sort = $sort,
                    updated = time::now()
                WHERE id = $feed
                AND author = $author;
            `)
            .addTransaction()
            .addRecord("feed", `feed:${id}`)
            .addRecord("author", author)
            .addRecords("users", input.users)
            .addRecords("topics", input.topics)
            .addParameter("name", input.name.trim())
            .addParameter("description", input.description.trim())
            .addParameter("types", input.types)
            .addParameter("mode", input.mode)
            .addParameter("sort", input.sort)
            .queryOne<SavedFeed>()
    }

    static async delete(author: string, id: string): Promise<boolean> {
        await new DatabaseQuery()
            .addSql(`
                DELETE feed
                WHERE id = $feed
                AND author = $author
                RETURN BEFORE;
            `)
            .addRecord("feed", `feed:${id}`)
            .addRecord("author", author)
            .queryOne<SavedFeed>()

        return true
    }

    private static validate(input: SavedFeedInput): void {
        new Validator("SavedFeed")
            .object(input, "body", (v, body) => {
                v.keys(body, ["name", "description", "users", "topics", "types", "mode", "sort"])
                v.string(body.name, "name")
                v.test(body.name, name => typeof name === "string" && name.trim().length > 0, "must not be empty", "name")
                v.string(body.description, "description", { minLength: 1, maxLength: 256 })
                v.test(body.description, description => typeof description === "string" && description.trim().length > 0, "must not be empty", "description")
                v.array(body.users, "users", (v, user) => {
                    v.test(user, candidate => this.isRecordOf(candidate, "user"), "must be a user record ID")
                })
                v.array(body.topics, "topics", (v, topic) => {
                    v.test(topic, candidate => this.isRecordOf(candidate, "topic"), "must be a topic record ID")
                })
                v.array(body.types, "types", (v, type) => {
                    v.in(type, ["post", "link", "thread", "gallery"])
                })
                v.test(body, feed =>
                    (Array.isArray(feed.users) && feed.users.length > 0)
                    || (Array.isArray(feed.topics) && feed.topics.length > 0)
                    || (Array.isArray(feed.types) && feed.types.length > 0),
                "must include at least one user, topic, or content type")
                v.in(body.mode, "mode", ["any", "all"])
                v.in(body.sort, "sort", ["new", "hot", "top"])
            })
            .confirm()
    }

    private static isRecordOf(value: unknown, table: string): boolean {
        return typeof value === "string" && parseRecordId(value)?.table === table
    }
}
