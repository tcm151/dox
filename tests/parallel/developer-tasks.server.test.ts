import { describe, expect, it } from "vitest"
import type { ScheduledTaskStatus } from "../../shared/types"
import { expectStatus, fetch, grabExampleServer, grabUser } from "../utils/test-server"

const admin = await grabUser("admin")
const exampleServer = await grabExampleServer("default")
const member = exampleServer.users.sampleUser03

describe("developer scheduled tasks API", () => {
    it("requires developer access", async () => {
        expectStatus(await fetch("/api/developer/scheduled-tasks"), 401)
        expectStatus(await member.fetchRaw("/api/developer/scheduled-tasks"), 403)
        expectStatus(await fetch("/api/developer/scheduled-tasks/unknown/run", { method: "POST" }), 401)
        expectStatus(await member.fetchRaw("/api/developer/scheduled-tasks/unknown/run", { method: "POST" }), 403)
        expectStatus(await admin.fetchRaw("/api/developer/scheduled-tasks/unknown/run", { method: "POST" }), 404)
    })

    it("returns named task intervals, run history, and next-run estimates", async () => {
        const tasks = await admin.fetch<ScheduledTaskStatus[]>("/api/developer/scheduled-tasks")

        expect(tasks.map(task => [task.id, task.name])).toEqual([
            ["cleanup-media-trash", "Cleanup Media Trash"],
            ["cleanup-old-reports", "Cleanup Old Reports"],
            ["email-spool", "Email Spool"],
            ["distribute-tokens", "Distribute Tokens"],
            ["expire-subscriptions", "Expire Subscriptions"],
        ])
        for (const task of tasks) {
            expect(task.intervalMs).toBe(600_000)
            expect(task.nextRunAt).toEqual(expect.any(String))
            expect(Date.parse(task.nextRunAt)).toBeGreaterThan(Date.now())
            expect(task.running).toEqual(expect.any(Boolean))
            expect(task.history.length).toBeGreaterThan(0)
            expect(task.history[0]).toMatchObject({
                taskId: task.id,
                action: "run",
                trigger: expect.stringMatching(/^(startup|interval|manual)$/),
                actor: null,
                startedAt: expect.any(String),
                completedAt: expect.any(String),
                durationMs: expect.any(Number),
                outcome: expect.stringMatching(/^(success|failure|skipped)$/),
            })
        }
    })
})
