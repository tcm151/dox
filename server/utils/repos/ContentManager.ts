import type { Pin } from "@@/shared/types"
import { parseRecordId } from "@@/shared/utils/records"

const managedContentTypes = ["post", "link", "thread", "gallery", "recording"]
const pinnableContentTypes = ["post", "link", "thread", "gallery"]

export class ContentManager {
    private static validateTarget(targetId: string, action: string) {
        const target = parseRecordId(targetId)
        const supportedTypes = action === "pinned" ? pinnableContentTypes : managedContentTypes
        if (!target || !supportedTypes.includes(target.table)) {
            throw httpError(400, `This content type cannot be ${action}.`)
        }

        return target
    }
    
    static async visit(targetId: string): Promise<number> {
        const target = await new DatabaseQuery()
            .addSql(`
                UPDATE $target SET
                    visits += 1
            `)
            .addRecord("target", targetId)
            .queryOne<{ visits: number }>()

        return target.visits
    }

    static async archive(targetId: string): Promise<void> {
        this.validateTarget(targetId, "archived")

        await new DatabaseQuery()
            .addSql(`
                IF $target.status NOT IN ["active", "archived"] {
                    fn::http(409, "This content cannot be archived in its current state.");
                };
                UPDATE $target SET
                    status = "archived"
                WHERE status = "active";
            `)
            .addTransaction()
            .addRecord("target", targetId)
            .execute()
    }

    static async restore(targetId: string): Promise<void> {
        this.validateTarget(targetId, "restored")

        await new DatabaseQuery()
            .addSql(`
                IF $target.status NOT IN ["active", "archived"] {
                    fn::http(409, "This content cannot be restored in its current state.");
                };
                UPDATE $target SET
                    status = "active"
                WHERE status = "archived";
            `)
            .addTransaction()
            .addRecord("target", targetId)
            .execute()
    }

    // TODO maybe extract pin logic into PinManager?
    static async pin(targetId: string, userId: string): Promise<boolean> {
        this.validateTarget(targetId, "pinned")

        await new DatabaseQuery()
            .addSql(`
                CREATE pin SET
                    item = $target,
                    scope = "app",
                    user = $user;
            `)
            .addRecord("target", targetId)
            .addRecord("user", userId)
            .execute()

        return true
    }

    static async listApplicationPins(): Promise<Pin[]> {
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
                WHERE scope = "app"
            `)
            .queryAll<Pin>()
    }

    static async setApplicationPinActive(id: string, active: boolean): Promise<boolean> {
        const pin = await new DatabaseQuery()
            .addSql(`
                UPDATE $pin SET
                    active = $active
                WHERE scope = "app"
            `)
            .addRecord("pin", `pin:${id}`)
            .addParameter("active", active)
            .queryOne<Pin>()

        return pin.active
    }

    static async deleteApplicationPin(id: string): Promise<boolean> {
        await new DatabaseQuery()
            .addSql(`
                DELETE pin
                WHERE id = $pin
                AND scope = "app";
            `)
            .addRecord("pin", `pin:${id}`)
            .execute()

        return true
    }

    static async save(targetId: string, userId: string) {
        const target = this.validateTarget(targetId, "saved")

        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($target) {
                    fn::http(404, "Content not found.");
                };
                UPDATE $target SET
                    votes.saves = array::union(votes.saves, [$user]);
            `)
            .addTransaction()
            .addRecord("target", `${target.table}:${target.id}`)
            .addRecord("user", userId)
            .execute()

        return true
    }

    static async unsave(targetId: string, userId: string) {
        const target = this.validateTarget(targetId, "unsaved")

        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($target) {
                    fn::http(404, "Content not found.");
                };
                IF $target.votes.saves CONTAINS $user {
                    UPDATE $target SET
                        votes.saves = array::difference(votes.saves, [$user]);
                };
            `)
            .addTransaction()
            .addRecord("target", `${target.table}:${target.id}`)
            .addRecord("user", userId)
            .execute()

        return true
    }
}