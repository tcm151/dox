import type { Notification, NotificationPage } from "@@/shared/types"
import DOMPurify from "isomorphic-dompurify"
import { marked } from "marked"
import { parseFragment, type DefaultTreeAdapterTypes } from "parse5"
import { getNotificationContextLabel, getNotificationContextPath } from "../../../shared/utils/notifications"
import { useFeedPaging } from "@@/server/utils/feedPagination"

export interface NotificationOptions {
    actor: string | null
    recipient: string
    context: string
    title: string
    message: string
    preview?: {
        title: string
        excerpt?: string
    }
}

type NotificationPaging = ReturnType<typeof useFeedPaging>
const excerptOmittedTags = new Set(["a", "audio", "img", "picture", "style", "template", "video"])
const recipientBatchSize = 50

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

    static async formatContentExcerpt(markdown: string | undefined): Promise<string> {
        const { text } = await this.renderEmailMessage(markdown ?? "", excerptOmittedTags)
        const excerpt = text.replace(/\s+/g, " ").trim()
        const characters = [...excerpt]
        const limit = 256

        if (characters.length > limit) {
            const preview = characters.slice(0, limit - 3).join("")
            const wordEnd = preview.lastIndexOf(" ")
            if (wordEnd > 0) return `${preview.slice(0, wordEnd)}...`
            return `${preview}...`
        }
        return excerpt
    }

    static async send({ recipient, ...options }: NotificationOptions): Promise<void> {
        await this.sendBatch([recipient], options)
    }

    static async sendBatch(recipients: string[], { actor, context, title, message, preview }: Omit<NotificationOptions, "recipient">): Promise<void> {
        const eligible = recipients.filter(recipient => recipient !== "user:deleted" && recipient !== actor)
        if (eligible.length === 0) return

        try {
            const { public: { baseUrl } } = useRuntimeConfig()
            const renderedTitle = await this.renderEmailTitle(title)
            const titleText = this.toPlainText(parseFragment(renderedTitle)).trim()
            const contextUrl = this.getContextUrl(context, baseUrl)
            const contextLabel = getNotificationContextLabel(context)
            const quotedMessage = message.split(/\r?\n/).map(line => `> ${line}`).join("\n")
            const notificationMessage = `${title}\n${quotedMessage}`
            const { html, text: bodyText } = preview
                ? await this.renderContentPreviewEmail(preview, renderedTitle, contextUrl, contextLabel)
                : await this.renderNotificationEmail(message, renderedTitle, contextUrl, contextLabel)

            const query = new DatabaseQuery()
                .addSql(`
                    LET $userSettings = (
                        SELECT user, notifications
                        FROM userSettings
                        WHERE user IN $recipients
                    );

                    FOR $settings IN $userSettings {
                        LET $recipient = $settings.user;

                        IF $settings.notifications.inApp {
                            CREATE notification SET
                                recipient = $recipient,
                                context = $context,
                                message = $message;
                        };

                        IF $settings.notifications.email {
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
                    };
                `)
                .addTransaction()
                .addRecord("context", context)
                .addParameter("message", notificationMessage)
                .addParameter("subject", titleText)
                .addParameter("emailText", `${titleText}\n\n${bodyText}\n\nView ${contextLabel}: ${contextUrl}`)
                .addParameter("html", html)

            for (let offset = 0; offset < eligible.length; offset += recipientBatchSize) {
                const batch = eligible.slice(offset, offset + recipientBatchSize)
                try {
                    await query.addRecords("recipients", batch).execute()
                }
                catch (error) {
                    console.error("Failed to create or queue notifications.", { recipients: batch, context, error })
                }
            }
        }
        catch (error) {
            console.error("Failed to prepare notification.", { context, error })
        }
    }

    private static getContextUrl(context: string, baseUrl: string): string {
        const destination = getNotificationContextPath(context)
        if (!destination) throw new Error("Notification context does not have a view route.")

        return new URL(destination.slice(1), `${baseUrl}/`).toString()
    }

    private static async renderNotificationEmail(message: string, titleHtml: string, contextUrl: string, contextLabel: string) {
        const renderedMessage = await this.renderEmailMessage(message)
        const html = await this.renderEmailTemplate("notification", {
            title: titleHtml,
            link: this.escapeHtml(contextUrl),
            context: this.escapeHtml(contextLabel),
            message: renderedMessage.html,
        })

        return { html, text: renderedMessage.text.trim() }
    }

    private static async renderContentPreviewEmail(preview: NonNullable<NotificationOptions["preview"]>, titleHtml: string, contextUrl: string, contextLabel: string) {
        const excerpt = preview.excerpt ?? ""
        const html = await this.renderEmailTemplate("content-preview", {
            title: titleHtml,
            link: this.escapeHtml(contextUrl),
            context: this.escapeHtml(contextLabel),
            contentTitle: this.escapeHtml(preview.title),
            excerpt: this.escapeHtml(excerpt),
        })

        return { html, text: excerpt ? `${preview.title}\n\n${excerpt}` : preview.title }
    }

    private static async renderEmailTemplate(templateName: "notification" | "content-preview", fields: Record<string, string>): Promise<string> {
        const template = await useStorage("assets:server").getItem(`templates/${templateName}.html`)
        if (typeof template !== "string") throw new Error(`Missing notification template: ${templateName}.`)
        return template.replace(/\{\{notification\.(\w+)\}\}/g, (_, key: string) => {
            if (!Object.hasOwn(fields, key)) throw new Error(`Unknown field "${key}" in notification template: ${templateName}.`)
            return fields[key]!
        })
    }

    private static async renderEmailTitle(title: string): Promise<string> {
        const markdownHtml = await marked.parseInline(title)
        return DOMPurify.sanitize(markdownHtml, {
            USE_PROFILES: { html: true },
            FORBID_TAGS: ["iframe"],
        })
    }

    private static async renderEmailMessage(message: string, omittedTags?: ReadonlySet<string>) {
        const markdownHtml = await marked.parse(message)
        const html = DOMPurify.sanitize(markdownHtml, {
            USE_PROFILES: { html: true },
            FORBID_TAGS: ["iframe"],
        })

        return {
            html,
            text: this.toPlainText(parseFragment(html), omittedTags),
        }
    }

    private static toPlainText(node: DefaultTreeAdapterTypes.Node, omittedTags?: ReadonlySet<string>): string {
        if (omittedTags?.has(node.nodeName)) return ""
        if ("value" in node) return node.value
        if (node.nodeName === "br" || node.nodeName === "hr") return "\n"
        if ("content" in node) return this.toPlainText(node.content, omittedTags)
        if (!("childNodes" in node)) return ""

        const content = node.childNodes.map(child => this.toPlainText(child, omittedTags)).join("")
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