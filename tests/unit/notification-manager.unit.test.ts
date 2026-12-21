import { beforeEach, expect, it, onTestFinished, vi } from "vitest"
import { NotificationManager } from "../../server/utils/repos/NotificationManager"
import { stubDatabaseQuery } from "../utils/test-database-query"

const notification = {
    actor: "user:author",
    context: "post:example",
    title: "A new post",
    message: "Example title",
}

beforeEach(() => {
    vi.stubGlobal("useRuntimeConfig", () => ({ public: { baseUrl: "https://example.test" } }))
    vi.stubGlobal("useStorage", () => ({ getItem: async () => "{{notification.title}} {{notification.message}}" }))
})

it("queues all eligible recipients in transactions of at most 50", async () => {
    const calls = stubDatabaseQuery({ execute: () => [] })
    const recipients = Array.from({ length: 51 }, (_, index) => `user:reader${index}`)

    await NotificationManager.sendBatch([notification.actor, ...recipients, "user:deleted"], notification)

    expect(calls.map(call => call.parameters.recipients)).toEqual([recipients.slice(0, 50), recipients.slice(50)])
    expect(calls.every(call => call.transaction)).toBe(true)
})

it("logs a failed batch and still queues later recipients", async () => {
    const error = new Error("Batch write failed.")
    const execute = vi.fn().mockRejectedValueOnce(error).mockResolvedValueOnce([])
    const calls = stubDatabaseQuery({ execute })
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    onTestFinished(() => log.mockRestore())
    const firstBatch = Array.from({ length: 50 }, (_, index) => `user:reader${index}`)
    const remaining = "user:remaining"

    await NotificationManager.sendBatch([...firstBatch, remaining], notification)

    expect(log).toHaveBeenCalledWith("Failed to create or queue notifications.", {
        recipients: firstBatch,
        context: notification.context,
        error,
    })
    expect(calls[1]?.parameters.recipients).toEqual([remaining])
})
