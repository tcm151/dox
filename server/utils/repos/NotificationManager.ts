import type { Notification, NotificationPage } from "@@/shared/types"
import DOMPurify from "isomorphic-dompurify"
import { marked } from "marked"
import { parseFragment, type DefaultTreeAdapterTypes } from "parse5"
import { getNotificationContextLabel } from "../../../shared/utils/notifications"
import { parseRecordId } from "../../../shared/utils/records"
import { useFeedPaging } from "@@/server/utils/feedPagination"

export interface NotificationOptions {
    actor: string | null
    recipient: string
    context: string
    title: string
    message: string
}

type NotificationPaging = ReturnType<typeof useFeedPaging>

export class NotificationManager {
    static async listInbox(userId: string, dismissed: boolean, paging: NotificationPaging): Promise<NotificationPage> {
        const { total } = await new DatabaseQuery()
            .addSql(`
                SELECT COUNT() AS total
                FROM notification
                WHERE recipient = $user
                AND ($dismissed = true OR viewed = false)
                GROUP ALL
            `)
            .addRecord("user", userId)
            .addParameter("dismissed", dismissed)
            .queryOne<{ total: number }>()

        const candidates = await new DatabaseQuery()
            .addSql(`
                SELECT id, recipient, context, message, time, viewed
                FROM notification
                WHERE recipient = $user
                AND ($dismissed = true OR viewed = false)
                ORDER BY time DESC, id ASC
                LIMIT $limit
                START $offset
            `)
            .addRecord("user", userId)
            .addParameter("dismissed", dismissed)
            .addParameter("limit", paging.limit)
            .addParameter("offset", paging.offset)
            .queryAll<Notification>()

        const page = await paging.createPage(candidates)
        return {
            total,
            ...page,
        }
    }

    static async dismissAll(userId: string): Promise<boolean> {
        await new DatabaseQuery()
            .addSql(`
                UPDATE notification SET
                    viewed = true
                WHERE recipient = $user
                AND viewed = false
            `)
            .addRecord("user", userId)
            .execute()

        return true
    }

    static async dismissOne(userId: string, notificationId: string): Promise<boolean> {
        const notification = await new DatabaseQuery()
            .addSql(`
                IF $notification.recipient = $user {
                    RETURN UPDATE $notification SET
                    viewed = true;
                }
                ELSE {
                    fn::http(404, "Notification not found.");
                }
            `)
            .addRecord("notification", notificationId)
            .addRecord("user", userId)
            .queryOne<Notification>()

        return notification.viewed
    }

    static async send({ actor, recipient, context, title, message }: NotificationOptions): Promise<void> {
        if (recipient === "user:deleted" || actor === recipient) return

        try {
            const { public: { baseUrl } } = useRuntimeConfig()
            const renderedTitle = await this.renderEmailTitle(title)
            const renderedMessage = await this.renderEmailMessage(message)
            const titleText = this.toPlainText(parseFragment(renderedTitle)).trim()
            const contextUrl = this.getContextUrl(context, baseUrl)
            const contextLabel = getNotificationContextLabel(context)
            const quotedMessage = message.split(/\r?\n/).map(line => `> ${line}`).join("\n")
            const notificationMessage = `${title}\n${quotedMessage}`
            let html = await useStorage("assets:server").getItem("templates/notification.html") as string
            html = html.replace("{{notification.title}}", renderedTitle)
            html = html.replace("{{notification.message}}", renderedMessage.html)
            html = html.replace("{{notification.link}}", this.escapeHtml(contextUrl))
            html = html.replace("{{notification.context}}", this.escapeHtml(contextLabel))

            await new DatabaseQuery()
                .addSql(`
                    LET $settings = (
                        SELECT VALUE notifications
                        FROM ONLY userSettings
                        WHERE user = $recipient
                        LIMIT 1
                    );

                    IF $settings.inApp {
                        CREATE notification SET
                            recipient = $recipient,
                            context = $context,
                            message = $message;
                    };

                    IF $settings.email {
                        LET $email = (
                            SELECT VALUE email
                            FROM ONLY account
                            WHERE user = $recipient
                            LIMIT 1
                        );
                        CREATE scheduledEmail SET
                            status = "pending",
                            recipient = $email,
                            subject = $subject,
                            text = $emailText,
                            html = $html;
                    };
                `)
                .addTransaction()
                .addRecord("recipient", recipient)
                .addRecord("context", context)
                .addParameter("message", notificationMessage)
                .addParameter("subject", titleText)
                .addParameter("emailText", `${titleText}\n\n${renderedMessage.text.trim()}\n\nView ${contextLabel}: ${contextUrl}`)
                .addParameter("html", html)
                .execute()
        }
        catch (error) {
            console.error("Failed to create or queue notification.", { recipient, context, error })
        }
    }

    private static getContextUrl(context: string, baseUrl: string): string {
        const record = parseRecordId(context)
        if (!record) throw new Error("Notification context is not a valid record ID.")

        const route = record.table === "report" ? "appeal" : record.table
        if (!["appeal", "recording", "comment", "gallery", "image", "link", "post", "thread", "topic", "user"].includes(route)) {
            throw new Error("Notification context does not have a view route.")
        }

        return new URL(`${route}/${encodeURIComponent(record.id)}`, `${baseUrl}/`).toString()
    }

    private static async renderEmailTitle(title: string): Promise<string> {
        const markdownHtml = await marked.parseInline(title)
        return DOMPurify.sanitize(markdownHtml, {
            USE_PROFILES: { html: true },
            FORBID_TAGS: ["iframe"],
        })
    }

    private static async renderEmailMessage(message: string) {
        const markdownHtml = await marked.parse(message)
        const html = DOMPurify.sanitize(markdownHtml, {
            USE_PROFILES: { html: true },
            FORBID_TAGS: ["iframe"],
        })

        return {
            html,
            text: this.toPlainText(parseFragment(html)),
        }
    }

    private static toPlainText(node: DefaultTreeAdapterTypes.Node): string {
        if ("value" in node) return node.value
        if (node.nodeName === "br" || node.nodeName === "hr") return "\n"
        if ("content" in node) return this.toPlainText(node.content)
        if (!("childNodes" in node)) return ""

        const content = node.childNodes.map(child => this.toPlainText(child)).join("")
        const blockElements = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "pre"])
        return blockElements.has(node.nodeName) ? `${content}\n` : content
    }

    private static escapeHtml(value: string): string {
        return value.replace(/[&<>"']/g, character => {
            switch (character) {
                case "&": return "&amp;"
                case "<": return "&lt;"
                case ">": return "&gt;"
                case "\"": return "&quot;"
                case "'": return "&#39;"
                default: return character
            }
        })
    }
}