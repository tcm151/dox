import type { Alert, Post, User } from "@@/shared/types"
import type { AlertPreview } from "@@/shared/types/previews"
import type { CreatePostRequest } from "@@/shared/types/requests"
import { NotificationManager } from "@@/server/utils/repos/NotificationManager"

export class AlertManager {
    static async getUserAlerts(user: string): Promise<AlertPreview[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT target.{id, name}
                FROM alert
                WHERE user = $user;
            `)
            .addRecord("user", user)
            .queryAll<AlertPreview>()
    }

    static async add(user: string, target: string): Promise<Alert["id"]> {
        const alert = await new DatabaseQuery()
            .addSql(`
                IF !record::exists($target) {
                    fn::http(404, "Alert target not found.");
                };
                IF $target = $user OR $target = user:deleted {
                    fn::http(400, "This user cannot be an alert target.");
                };

                LET $type = record::tb($target);
                IF $type = "user" AND $user.following CONTAINSNOT $target {
                    fn::http(403, "Follow this user before enabling alerts.");
                };
                IF $type = "topic" AND $user.topics CONTAINSNOT $target {
                    fn::http(403, "Follow this topic before enabling alerts.");
                };
                IF $type = "publication" AND $target.status != "active" {
                    fn::http(409, "This publication is not active.");
                };

                LET $existing = (
                    SELECT VALUE id
                    FROM ONLY alert
                    WHERE user = $user
                    AND target = $target
                    LIMIT 1
                );
                IF $existing != NONE {
                    fn::http(409, "You are already getting alerts for this target.");
                };

                RETURN CREATE ONLY alert SET
                    user = $user,
                    target = $target;
            `)
            .addTransaction()
            .addRecord("user", user)
            .addRecord("target", target)
            .queryValue<Alert>()

        return alert.id
    }

    static async remove(user: string, target: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                DELETE FROM alert
                WHERE user = $user
                AND target = $target;
            `)
            .addRecord("user", user)
            .addRecord("target", target)
            .execute()
    }

    static async sendPostAlerts(author: User, post: Post, access: Pick<CreatePostRequest, "requiredTier" | "publicExcerpt">): Promise<void> {
        try {
            const recipients = await this.getPostRecipients(post.id)
            if (recipients.length === 0) return

            const membershipRequired = access.requiredTier !== undefined
            const markdown = membershipRequired ? access.publicExcerpt : post.content
            const preview = {
                title: post.title,
                excerpt: await NotificationManager.formatContentExcerpt(markdown),
            }
            if (!preview.excerpt && membershipRequired) {
                preview.excerpt = "A membership is required to read this post."
            }
            await NotificationManager.sendBatch(recipients, {
                actor: author.id,
                context: post.id,
                title: `**${author.name}** published a new post`,
                message: post.title,
                preview,
            })
        }
        catch (error) {
            console.error("Failed to send post alerts.", { post: post.id, error })
        }
    }

    private static async getPostRecipients(postId: Post["id"]): Promise<string[]> {
        return await new DatabaseQuery()
            .addSql(`
                LET $publications = (
                    SELECT VALUE publication
                    FROM publicationContent
                    WHERE content = $post AND publication.status = "active"
                );
                LET $targets = [$post.user] + $post.topics + $publications;

                RETURN (
                    SELECT VALUE user
                    FROM alert
                    WHERE target IN $targets
                    AND user != $post.user
                    AND user != user:deleted
                    GROUP BY user
                );
            `)
            .addTransaction()
            .addRecord("post", postId)
            .queryValue<string[]>()
    }
}
