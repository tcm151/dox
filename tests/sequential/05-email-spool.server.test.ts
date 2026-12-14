import { describe, expect, vi } from "vitest"
import type { AppSettings } from "../../shared/types"
import { stubDatabaseQuery } from "../utils/test-database-query"
import { expectStatus, grabUser } from "../utils/test-server"
import { test as it } from "../utils/vitest-fixtures"

const admin = await grabUser("admin")
const { EmailSpool } = await import("../../server/utils/repos/EmailSpool")

type EmailFixture = {
    id: string
    status: string
    time: string
    attempts: number
    recipient: string
    subject: string
    text: string
    html: string
}

type SpoolUpdate = {
    email: unknown
    status: string | undefined
    attemptsIncremented: boolean
}

function stubSpoolDatabase(
    email: EmailFixture,
    options: { claimable?: boolean, updateError?: Error } = {},
) {
    const updates: SpoolUpdate[] = []

    vi.stubGlobal("useRuntimeConfig", () => ({
        smtp: {
            host: "127.0.0.1",
            port: "2525",
            user: "",
            pass: "",
            title: "test@example.com",
        },
    }))
    stubDatabaseQuery({
        queryValue: () => 0,
        queryAll: ({ sql, parameters }) => {
            if (sql.includes("status = $status")) {
                if (options.updateError) throw options.updateError
                const status = typeof parameters.status === "string" ? parameters.status : undefined
                updates.push({
                    email: parameters.email,
                    status,
                    attemptsIncremented: sql.includes("attempts += 1"),
                })
                return [email]
            }

            if (sql.includes('status = "sending"') && sql.includes("WHERE status IN")) {
                return options.claimable === false ? [] : [email]
            }

            return [email]
        },
        execute: ({ sql, parameters }) => {
            const status = typeof parameters.status === "string"
                ? parameters.status
                : sql.includes('status = "sent"') ? "sent" : undefined
            updates.push({
                email: parameters.email,
                status,
                attemptsIncremented: sql.includes("attempts += 1"),
            })
        },
    })

    return updates
}

function createEmail(attempts: number): EmailFixture {
    return {
        id: "scheduledEmail:spool-transition-test",
        status: "retrying",
        time: "2026-11-09T00:00:00Z",
        attempts,
        recipient: "recipient@example.com",
        subject: "Spool transition test",
        text: "test",
        html: "<p>test</p>",
    }
}

async function createSpoolHarness(
    email: EmailFixture,
    maxRetries = 3,
    options: { claimable?: boolean, updateError?: Error } = {},
) {
    const appSettings = await admin.fetch<AppSettings>("/api/settings/default")
    const settings = {
        ...appSettings,
        email: {
            ...appSettings.email,
            spool: {
                ...appSettings.email.spool,
                maxRetries,
            },
        },
    }
    const settingsManager = { get: vi.fn(async () => settings) }
    const updates = stubSpoolDatabase(email, options)
    return { spool: new EmailSpool(settingsManager), updates }
}

describe("email spool", () => {
    it("persists spool limits through the admin app settings workflow", async ({ appSettings }) => {
        const originalSettings = appSettings.original
        const spool = {
            dailyLimit: 100,
            batchLimit: 10,
            maxRetries: 3,
        }
        const updatedSettings: AppSettings = {
            ...originalSettings,
            email: {
                ...originalSettings.email,
                spool,
            },
        }

        try {
            expectStatus(await appSettings.update(updatedSettings), 200)

            const savedSettings = await admin.fetch<AppSettings>("/api/settings/default")
            expect(savedSettings.email.spool).toEqual(spool)
        }
        finally {
            await appSettings.restore()
        }
    })

    it("loads persisted spool settings through its injected settings manager", async () => {
        const settings = await admin.fetch<AppSettings>("/api/settings/default")
        const settingsManager = { get: vi.fn(async () => settings) }
        let sentToday = 97
        let selectedBatch = 0
        let pendingQueries = 0

        class TestDatabaseQuery {
            addSql() {
                return this
            }

            addParameter(name: string, value: number) {
                if (name === "batch") selectedBatch = value
                return this
            }

            async queryValue<T>() {
                return sentToday as T
            }

            async queryAll<T>() {
                pendingQueries++
                return [] as T[]
            }
        }

        vi.stubGlobal("useRuntimeConfig", () => ({
            smtp: {
                host: "127.0.0.1",
                port: "2525",
                user: "",
                pass: "",
                title: "test@example.com",
            },
        }))
        vi.stubGlobal("DatabaseQuery", TestDatabaseQuery)

        try {
            const spool = new EmailSpool(settingsManager)

            expect(await spool.getPending()).toEqual([])
            expect(settingsManager.get).toHaveBeenCalledOnce()
            expect(selectedBatch).toBe(3)
            expect(pendingQueries).toBe(1)

            sentToday = 100
            expect(await spool.getPending()).toEqual([])
            expect(settingsManager.get).toHaveBeenCalledTimes(2)
            expect(pendingQueries).toBe(1)
        }
        finally {
            vi.unstubAllGlobals()
        }
    })

    it("marks successfully sent emails and increments their attempts", async () => {
        const email = createEmail(0)
        const { spool, updates } = await createSpoolHarness(email)

        vi.spyOn(spool, "sendEmail").mockResolvedValue(
            {} as Awaited<ReturnType<typeof spool.sendEmail>>,
        )

        await spool.spool()

        expect(updates).toEqual([{
            email: email.id,
            status: "sent",
            attemptsIncremented: true,
        }])
    })

    it("does not send an email that another worker has claimed", async () => {
        const email = createEmail(0)
        const { spool, updates } = await createSpoolHarness(email, 3, { claimable: false })

        const sendEmail = vi.spyOn(spool, "sendEmail").mockResolvedValue(
            {} as Awaited<ReturnType<typeof spool.sendEmail>>,
        )

        await spool.spool()

        expect(sendEmail).not.toHaveBeenCalled()
        expect(updates).toEqual([])
    })

    it("requeues failed emails while retries remain", async () => {
        const email = createEmail(2)
        const { spool, updates } = await createSpoolHarness(email, 3)

        vi.spyOn(spool, "sendEmail").mockRejectedValue(new Error("SMTP unavailable"))

        await spool.spool()

        expect(updates).toEqual([{
            email: email.id,
            status: "retrying",
            attemptsIncremented: true,
        }])
    })

    it("marks failed emails terminal after the configured retries are exhausted", async () => {
        const email = createEmail(3)
        const { spool, updates } = await createSpoolHarness(email, 3)

        vi.spyOn(spool, "sendEmail").mockRejectedValue(new Error("SMTP unavailable"))

        await spool.spool()

        expect(updates).toEqual([{
            email: email.id,
            status: "failed",
            attemptsIncremented: true,
        }])
    })

    it("logs failed delivery with a safe error code instead of raw SMTP details", async () => {
        const email = createEmail(0)
        const { spool, updates } = await createSpoolHarness(email)
        const error = Object.assign(new Error("password=fixture-secret"), { code: "EAUTH" })
        const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined)

        try {
            vi.spyOn(spool, "sendEmail").mockRejectedValue(error)

            await spool.spool()

            expect(updates).toEqual([{
                email: email.id,
                status: "retrying",
                attemptsIncremented: true,
            }])
            expect(errorLog).toHaveBeenCalledWith("Scheduled email delivery failed.", {
                email: email.id,
                attempt: 1,
                nextStatus: "retrying",
                errorCode: "EAUTH",
            })
            expect(JSON.stringify(errorLog.mock.calls)).not.toContain("fixture-secret")
        }
        finally {
            errorLog.mockRestore()
        }
    })

    it("does not retry after SMTP accepts an email but its sent status update fails", async () => {
        const email = createEmail(0)
        const { spool, updates } = await createSpoolHarness(email, 3, {
            updateError: new Error("Database unavailable"),
        })
        const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined)

        try {
            const sendEmail = vi.spyOn(spool, "sendEmail").mockResolvedValue(
                {} as Awaited<ReturnType<typeof spool.sendEmail>>,
            )

            await spool.spool()

            expect(sendEmail).toHaveBeenCalledOnce()
            expect(updates).toEqual([])
            expect(errorLog).toHaveBeenCalledWith(
                "SMTP accepted a scheduled email, but its sent status could not be persisted.",
                {
                    email: email.id,
                    attempt: 1,
                    errorCode: "unknown",
                },
            )
        }
        finally {
            errorLog.mockRestore()
        }
    })

    it("sends a scheduled email only once across concurrent workers", async () => {
        const email = createEmail(0)
        const settings = await admin.fetch<AppSettings>("/api/settings/default")
        let status = "retrying"
        let attempts = 0

        vi.stubGlobal("useRuntimeConfig", () => ({
            smtp: {
                host: "127.0.0.1",
                port: "1",
                user: "",
                pass: "",
                title: "test@example.com",
            },
        }))
        stubDatabaseQuery({
            queryValue: () => 0,
            queryAll: ({ sql, parameters }) => {
                if (sql.includes("status = $status")) {
                    if (status !== "sending") return []
                    status = String(parameters.status)
                    attempts++
                    return [{ ...email, status, attempts }]
                }

                if (sql.includes('status = "sending"') && sql.includes("WHERE status IN")) {
                    if (!["pending", "retrying"].includes(status)) return []
                    status = "sending"
                    return [{ ...email, status }]
                }

                return ["pending", "retrying"].includes(status) ? [{ ...email, status }] : []
            },
        })

        const settingsManager = { get: vi.fn(async () => settings) }
        const workers = [new EmailSpool(settingsManager), new EmailSpool(settingsManager)]
        const senders = workers.map(worker =>
            vi.spyOn(worker, "sendEmail").mockResolvedValue(
                {} as Awaited<ReturnType<typeof worker.sendEmail>>,
            ),
        )
        for (const worker of workers) {
            vi.spyOn(worker, "getPending").mockResolvedValue([email])
        }

        await Promise.all(workers.map(worker => worker.spool()))

        expect(senders.reduce((total, sender) => total + sender.mock.calls.length, 0)).toBe(1)
        expect({ status, attempts }).toEqual({ status: "sent", attempts: 1 })
    })
})
