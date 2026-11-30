import type { Record } from "@@/shared/types"
import { SettingsManager } from "@@/server/utils/SettingsManager"
import * as nodemailer from "nodemailer"

export interface Email extends Record {
    status: string
    time: string
    attempts: number
    recipient: string
    subject: string
    text?: string
    html: string
}

type SettingsProvider = Pick<typeof SettingsManager, "get">

export class EmailSpool {
    private client: nodemailer.Transporter
    private settings: SettingsProvider

    constructor(settingsManager: SettingsProvider) {
        const { smtp } = useRuntimeConfig()

        this.settings = settingsManager
        this.client = nodemailer.createTransport({
            host: smtp.host,
            port: Number.parseInt(smtp.port),
            secure: false,
            auth: {
                user: smtp.user,
                pass: smtp.pass,
            }
        })
    }

    async sendEmail(email: Email) {
        const { smtp } = useRuntimeConfig()
        return await this.client.sendMail({
            from: smtp.title,
            to: email.recipient,
            subject: email.subject,
            text: email.text ?? 'Oops.',
            html: email.html
        })
    }

    async getPending() {
        const batchLimit = await this.getRemainingDailyAmount()
        if (batchLimit === 0) return []

        return new DatabaseQuery()
            .addSql(`
                SELECT *
                FROM scheduledEmail
                WHERE status IN ["pending", "retrying"]
                ORDER BY time ASC
                LIMIT $batch
            `)
            .addParameter("batch", batchLimit)
            .queryAll<Email>()
    }

    async getRemainingDailyAmount() {
        const settings = (await this.settings.get()).email.spool
        const sentToday = await new DatabaseQuery()
            .addSql(`
                SELECT VALUE COUNT() AS count
                FROM scheduledEmail
                WHERE status IN ["sent", "sending"]
                AND time::round(time, 1d) = time::round(time::now(), 1d)
            `)
            .queryValue<number>()

        const remainingDailyAmount = Math.max(0, settings.dailyLimit - (sentToday ?? 0))
        return Math.max(0, Math.min(settings.batchLimit, remainingDailyAmount))
    }

    async spool(): Promise<void> {
        const pending = await this.getPending()
        if (pending.length === 0) return

        const maxRetries = (await this.settings.get()).email.spool.maxRetries
        for (const email of pending) {
            if (!await this.claim(email)) continue

            try {
                await this.sendEmail(email)
            }
            catch (error: unknown) {
                const nextStatus = (email.attempts >= maxRetries)
                    ? "failed"
                    : "retrying"

                console.error("Scheduled email delivery failed.", {
                    email: email.id,
                    attempt: email.attempts + 1,
                    nextStatus,
                    errorCode: EmailSpool.getErrorCode(error),
                })

                await this.updateStatus(email, nextStatus)
                continue
            }

            try {
                await this.updateStatus(email, "sent")
            }
            catch (error: unknown) {
                console.error("SMTP accepted a scheduled email, but its sent status could not be persisted.", {
                    email: email.id,
                    attempt: email.attempts + 1,
                    errorCode: EmailSpool.getErrorCode(error),
                })
            }
        }
    }

    private async claim(email: Email): Promise<boolean> {
        const claimed = await new DatabaseQuery()
            .addSql(`
                UPDATE $email SET
                    status = "sending",
                    time = time::now()
                WHERE status IN ["pending", "retrying"]
                RETURN AFTER
            `)
            .addTransaction()
            .addRecord("email", email.id)
            .queryAll<Email>()

        return claimed.length > 0
    }

    private async updateStatus(email: Email, status: string): Promise<void> {
        const updated = await new DatabaseQuery()
            .addSql(`
                UPDATE $email SET
                    status = $status,
                    attempts += 1
                WHERE status = "sending"
                RETURN AFTER
            `)
            .addTransaction()
            .addRecord("email", email.id)
            .addParameter("status", status)
            .queryAll<Email>()

        if (updated.length === 0) {
            throw new Error("Scheduled email is no longer claimed by this worker.")
        }
    }

    private static getErrorCode(error: unknown): string {
        if (
            typeof error !== "object"
            || error === null
            || !("code" in error)
            || typeof error.code !== "string"
            || !/^[A-Z0-9_]{1,32}$/.test(error.code)
        ) return "unknown"

        return error.code
    }
}