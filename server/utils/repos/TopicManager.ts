import type { Pin, Topic, User } from "@@/shared/types"
import type { UpdateTopicRequest } from "@@/shared/types/requests"
import { hasRole } from "@@/shared/utils/roles"
import { tokenBalanceLimit } from "@@/shared/utils/tokens"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export class TopicManager {
    static async listAvailable(): Promise<Pick<Topic, "id" | "score">[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, score
                FROM topic
                WHERE status = "active"
                ORDER BY score DESC
            `)
            .queryAll<Pick<Topic, "id" | "score">>()
    }

    static async listModerated(userId: User["id"]): Promise<Topic[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT *
                FROM topic
                WHERE moderators CONTAINS $user
                ORDER BY score DESC
            `)
            .addRecord("user", userId)
            .queryAll<Topic>()
    }

    static async getDetails(topicId: Topic["id"], viewer?: User): Promise<Topic> {
        if (viewer) await UserSettingsManager.isBlocked(viewer, topicId, 404)

        return await new DatabaseQuery()
            .addSql(`
                SELECT id, description, photo, rules, status, posts, threads, links,
                    galleries.{id, user.{id, name, roles}, title, description, tags, time, topics, comments,
                        images.{id, url, description}, votes, score, visits, status, moderation},
                    followers, moderators.{id, name, roles}, moderation, time, visits, votes, score, firstUsed
                FROM $topic
            `)
            .addRecord("topic", topicId)
            .queryOne<Topic>()
    }

    static async getModerationProfile(topicId: Topic["id"], user: User): Promise<Pick<Topic, "id" | "description" | "photo" | "rules" | "moderation" | "moderators">> {
        const profile = await new DatabaseQuery()
            .addSql(`
                SELECT id, description, photo, rules, moderation, moderators.{id, name, roles}
                FROM $topic
            `)
            .addRecord("topic", topicId)
            .queryOne<Pick<Topic, "id" | "description" | "photo" | "rules" | "moderation" | "moderators">>()

        if (!hasRole(user, "admin") && !profile.moderators.some(moderator => moderator.id === user.id)) {
            throw httpError(403, "You are not allowed to update this topic profile.")
        }

        return profile
    }

    static async getRelatedTopics(topicId: Topic["id"]): Promise<{ id: string, count: number }[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, count()
                FROM (
                    SELECT topics AS id
                    FROM post, thread, gallery, link, recording
                    WHERE topics CONTAINS $topic
                    SPLIT topics
                )
                WHERE id != $topic
                GROUP BY id
                ORDER BY count DESC
                LIMIT 5
            `)
            .addRecord("topic", topicId)
            .queryAll<{ id: string, count: number }>()
    }

    static async list() {
        return await new DatabaseQuery()
            .addSql(`
                SELECT *
                FROM topic
                ORDER BY score DESC
            `)
            .queryAll<Topic>()
    }

    static async updatePhoto(topicId: Topic["id"], userId: User["id"], photo: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($topic) {
                    fn::http(404, "Topic not found.");
                };
                IF NOT ($user.roles CONTAINS "admin" OR ($user.roles CONTAINS "moderator" AND $topic.moderators CONTAINS $user)) {
                    fn::http(403, "You cannot update this topic photo.");
                };
                IF !record::exists($photo) OR $photo.category != "image" OR $photo.status != "active" {
                    fn::http(404, "Image not found.");
                };
                IF $photo.user != $user {
                    fn::http(403, "You can only use an image you uploaded.");
                };
                IF $photo.linked != $topic {
                    fn::http(403, "This image was not uploaded for this topic.");
                };
                LET $oldPhoto = $topic.photo;
                UPDATE $topic SET
                    photo = $photo;

                IF $oldPhoto != NONE AND $oldPhoto != $photo {
                    LET $deleted = (DELETE ONLY $oldPhoto RETURN BEFORE);
                    IF $deleted != NONE {
                        IF $deleted.user.tokens + $deleted.tokens > $tokenBalanceLimit {
                            fn::http(409, "The previous photo's refund would exceed its owner's token balance limit.");
                        };
                        UPDATE $deleted.user
                            SET tokens += $deleted.tokens;

                        CREATE type::record("mediaTrash", $deleted.id) SET
                            type = "image",
                            extension = $deleted.type;
                    };
                };
            `)
            .addTransaction()
            .addRecord("topic", topicId)
            .addRecord("user", userId)
            .addRecord("photo", photo)
            .addParameter("tokenBalanceLimit", tokenBalanceLimit)
            .execute()
    }

    static async clearPhoto(topicId: Topic["id"], userId: User["id"]): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($topic) {
                    fn::http(404, "Topic not found.");
                };
                IF NOT ($user.roles CONTAINS "admin" OR ($user.roles CONTAINS "moderator" AND $topic.moderators CONTAINS $user)) {
                    fn::http(403, "You cannot clear this topic photo.");
                };
                UPDATE $topic UNSET photo;
            `)
            .addTransaction()
            .addRecord("topic", topicId)
            .addRecord("user", userId)
            .execute()
    }

    static async updateSettings(topicId: string, userId: string, settings: UpdateTopicRequest): Promise<unknown[][]> {
        return await new DatabaseQuery()
            .addSql(`
                IF !record::exists($topic) {
                    fn::http(404, "Topic not found.");
                };
                IF NOT ($topic.moderators CONTAINS $user OR $user.roles CONTAINS "admin") {
                    fn::http(403, "You cannot update this topic profile.");
                };
                UPDATE $topic SET
                    description = $description,
                    moderation = $moderation,
                    rules = $rules;
            `)
            .addTransaction()
            .addRecord("user", userId)
            .addRecord("topic", topicId)
            .addParameter("description", settings.description)
            .addParameter("moderation", settings.moderation)
            .addParameter("rules", settings.rules)
            .execute<unknown>()
    }

    static async follow(viewer: User, topicId: string) {
        await UserSettingsManager.isBlocked(viewer, topicId)

        return await new DatabaseQuery()
            .addSql(`
                UPDATE $user SET
                    topics = array::union(topics, [$topic]);

                UPDATE $topic SET
                    votes.positive = array::union(votes.positive, [$user]);
            `)
            .addTransaction()
            .addRecord("user", viewer.id)
            .addRecord("topic", topicId)
            .execute()
    }

    static async unfollow(userId: string, topicId: string) {
        return await new DatabaseQuery()
            .addSql(`
                UPDATE $user SET
                    topics = array::difference(topics, [$topic]);

                LET $alert = (
                    SELECT VALUE id
                    FROM ONLY alert
                    WHERE user = $user
                    AND target = $topic
                );
                IF $alert != NONE {
                    DELETE $alert;
                }
            `)
            .addRecord("user", userId)
            .addRecord("topic", topicId)
            .execute()
    }

    static async listFollowers(topicId: string): Promise<User[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, name, roles, traits, dateJoined, votes, score
                FROM user
                WHERE topics CONTAINS $topic
                ORDER BY score
            `)
            .addRecord("topic", topicId)
            .queryAll<User>()
    }

    static async listFollowedByUser(userId: User["id"], viewer: User | undefined): Promise<Pick<Topic, "id" | "firstUsed" | "votes" | "score">[]> {
        if (!await UserSettingsManager.canViewProfile(userId, viewer)) return []

        return await new DatabaseQuery()
            .addSql(`
                SELECT id, firstUsed, votes, score
                FROM topic
                WHERE $user.topics CONTAINS id
                ORDER BY score DESC
            `)
            .addRecord("user", userId)
            .queryAll<Pick<Topic, "id" | "firstUsed" | "votes" | "score">>()
    }

    static async listPins(topicId: string): Promise<Pin[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id,
                    item.{ id, user.{id, name, roles}, title, content, tags, time, visits, score, votes,
                        replyTo.{id, title, tags}, topics, comments, images.{id, url, description}, status, edited, timeEdited, moderation.{locked, slowed},
                        description, url, preview, quote.{id, content, tags, time, replies, topics, votes, visits, status, user.{id, name, roles}},
                        replies, ancestors, chain },
                    IF record::tb(item) = "post" THEN string::slice(item.content ?? "", 0, 1024) ELSE item.content END AS item.content,
                    scope, topic, user.{id, name, roles}, active, time
                FROM pin
                WHERE scope = "topic"
                AND topic = $topic
                AND active = true
                AND record::exists(item) AND item.status = "active"
                ORDER BY time DESC
            `)
            .addRecord("topic", topicId)
            .queryAll<Pin>()
    }

    static async listPinsForManagement(topicId: string, userId: string): Promise<Pin[]> {
        return await new DatabaseQuery()
            .addSql(`
                IF !record::exists($topic) {
                    fn::http(404, "Topic not found.");
                };
                IF NOT ($user.roles CONTAINS "admin" OR $topic.moderators CONTAINS $user) {
                    fn::http(403, "You cannot manage pins for this topic.");
                };
                SELECT id,
                    item.{ id, user.{id, name, roles}, title, content, tags, time, visits, score, votes,
                        replyTo.{id, title, tags}, topics, comments, images.{id, url, description}, status, edited, timeEdited, moderation.{locked, slowed},
                        description, url, preview, quote.{id, content, tags, time, replies, topics, votes, visits, status, user.{id, name, roles}},
                        replies, ancestors, chain },
                    IF record::tb(item) = "post" THEN string::slice(item.content ?? "", 0, 1024) ELSE item.content END AS item.content,
                    scope, topic, user.{id, name, roles}, active, time
                FROM pin
                WHERE scope = "topic" AND topic = $topic
                AND record::exists(item) AND item.status = "active"
                ORDER BY time DESC
            `)
            .addTransaction()
            .addRecord("topic", topicId)
            .addRecord("user", userId)
            .queryAll<Pin>()
    }

    static async addPin(topicId: string, itemId: string, userId: string): Promise<boolean> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($topic) {
                    fn::http(404, "Topic not found.");
                };
                IF NOT ($user.roles CONTAINS "admin" OR $topic.moderators CONTAINS $user) {
                    fn::http(403, "You cannot manage pins for this topic.");
                };
                IF !record::exists($item) {
                    fn::http(404, "Content not found.");
                };
                IF $item.status != "active" OR !($item.topics CONTAINS $topic) OR (record::tb($item) = "thread" AND $item.replyTo != NONE) {
                    fn::http(400, "Only active top-level content in this topic can be pinned.");
                };

                LET $existing = (
                    SELECT VALUE id
                    FROM pin
                    WHERE item = $item
                    AND scope = "topic"
                    AND topic = $topic
                    LIMIT 1
                );
                IF $existing.len() > 0 {
                    fn::http(409, "This content is already pinned for this topic.");
                };

                CREATE pin SET
                    item = $item,
                    scope = "topic",
                    topic = $topic,
                    user = $user,
                    active = true;
            `)
            .addTransaction()
            .addRecord("topic", topicId)
            .addRecord("item", itemId)
            .addRecord("user", userId)
            .execute()

        return true
    }

    static async setPinActive(topicId: string, pinId: string, userId: string, active: boolean): Promise<boolean> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($topic) {
                    fn::http(404, "Topic not found.");
                };
                IF NOT ($user.roles CONTAINS "admin" OR $topic.moderators CONTAINS $user) {
                    fn::http(403, "You cannot manage pins for this topic.");
                };
                LET $pinRecord = (
                    SELECT VALUE id FROM ONLY pin
                    WHERE id = $pin AND scope = "topic" AND topic = $topic
                    LIMIT 1
                );
                IF $pinRecord = NONE {
                    fn::http(404, "Topic pin not found.");
                };
                UPDATE $pinRecord SET active = $active;
            `)
            .addTransaction()
            .addRecord("topic", topicId)
            .addRecord("pin", pinId)
            .addRecord("user", userId)
            .addParameter("active", active)
            .execute()

        return active
    }

    static async deletePin(topicId: string, pinId: string, userId: string): Promise<boolean> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($topic) {
                    fn::http(404, "Topic not found.");
                };
                IF NOT ($user.roles CONTAINS "admin" OR $topic.moderators CONTAINS $user) {
                    fn::http(403, "You cannot manage pins for this topic.");
                };
                LET $pinRecord = (
                    SELECT VALUE id FROM ONLY pin
                    WHERE id = $pin AND scope = "topic" AND topic = $topic
                    LIMIT 1
                );
                IF $pinRecord = NONE {
                    fn::http(404, "Topic pin not found.");
                };
                DELETE $pinRecord;
            `)
            .addTransaction()
            .addRecord("topic", topicId)
            .addRecord("pin", pinId)
            .addRecord("user", userId)
            .execute()

        return true
    }
}
