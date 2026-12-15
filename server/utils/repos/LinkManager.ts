import type { Link, User } from "@@/shared/types"
import type { CreateLinkRequest } from "@@/shared/types/requests"
import type { H3Event } from "h3"
import { ModerationManager } from "@@/server/utils/repos/ModerationManager"
import { PublicationAccessManager } from "@@/server/utils/repos/PublicationAccessManager"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"
import { linkPreviewManager } from "@@/server/utils/repos/LinkPreviewManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export class LinkManager {
    static async getDetails(linkId: Link["id"], viewer?: User, event?: H3Event): Promise<Link> {
        const link = await new DatabaseQuery()
            .addSql(`
                SELECT id, user.{id, name, roles}, title, description, url, preview, tags, time, topics,
                    votes, score, status, edited, timeEdited, visits, moderation,
                    (
                        SELECT id, time, user.{id, name, roles}, context,
                            replyTo, content, tags, votes, score, edited, status, timeEdited, moderation
                        FROM $link.comments
                        ORDER BY time DESC
                    ) AS comments
                FROM $link
            `)
            .addRecord("link", linkId)
            .queryOne<Link>()

        return await PublicationAccessManager.applyContentAccess(link, viewer, event)
    }

    static async create(user: User, link: CreateLinkRequest): Promise<Link["id"]> {
        await SettingsManager.canPublish("links", link.topics)
        await UserSettingsManager.isBlocked(user, link.topics)
        await ModerationManager.checkTopicCooldown(user.id, link.topics)
        const preview = await linkPreviewManager.get(link.url).catch(() => ({}))

        const createdLink = await new DatabaseQuery()
            .addSql(`
                LET $unavailableTopics = (
                    SELECT VALUE id
                    FROM topic
                    WHERE id IN $topics AND status != "active"
                );
                IF $unavailableTopics.len() > 0 {
                    fn::http(409, "Locked topics cannot be assigned to new content.");
                };

                RETURN CREATE link SET
                    user = $user,
                    title = $title,
                    description = $description,
                    url = $url,
                    preview = $preview,
                    tags = $tags,
                    topics = $topics,
                    votes.positive = [$user];
            `)
            .addTransaction()
            .addRecord("user", user.id)
            .addParameter("title", link.title)
            .addParameter("description", link.description ?? "")
            .addParameter("url", link.url)
            .addParameter("preview", preview)
            .addParameter("tags", link.tags ?? [])
            .addRecords("topics", link.topics)
            .queryOne<Pick<Link, "id">>()

        return createdLink.id
    }

    static async editDescription(linkId: Link["id"], userId: User["id"], description: string): Promise<Link> {
        return await new DatabaseQuery()
            .addSql(`
                IF $link.user != $user {
                    fn::http(403, "You are not the author of this link.");
                };

                RETURN UPDATE $link SET
                    description = $description,
                    edited = true,
                    timeEdited = time::now();
            `)
            .addTransaction()
            .addRecord("link", linkId)
            .addRecord("user", userId)
            .addParameter("description", description)
            .queryOne<Link>()
    }

    static async delete(linkId: Link["id"], userId: User["id"]): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF $link.user != $user AND $user.roles CONTAINSNOT "admin" {
                    fn::http(403, "You are not allowed to do this.");
                };

                LET $topics = $link.topics;
                DELETE pin WHERE item = $link;
                
                IF $link.comments.len() > 0 {
                    UPDATE $link SET
                        url = "",
                        description = "[deleted]",
                        preview = {},
                        tags = [],
                        topics = [],
                        status = "deleted";
                }
                ELSE {
                    DELETE ONLY $link;
                };

                FOR $topic IN $topics {
                    IF record::exists($topic) {
                        IF $topic.posts.len() = 0 AND $topic.threads.len() = 0 AND $topic.galleries.len() = 0 AND $topic.links.len() = 0 {
                            DELETE $topic;
                        };
                    };
                };
            `)
            .addTransaction()
            .addRecord("link", linkId)
            .addRecord("user", userId)
            .execute()
    }
}
