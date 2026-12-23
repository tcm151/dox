import { describe, expect, it } from "vitest"
import type { ScheduledTask } from "../../shared/types"
import { expectStatus, fetch, grabExampleServer, grabUser } from "../utils/test-server"

const admin = await grabUser("admin")
const exampleServer = await grabExampleServer("default")
const member = exampleServer.users.sampleUser03

describe("developer scheduled tasks API", () => {
    it("requires developer access", async () => {
        expectStatus(await fetch("/api/developer/tasks"), 401)
        expectStatus(await member.fetchRaw("/api/developer/tasks"), 403)
        expectStatus(await fetch("/api/developer/tasks/unknown/run", { method: "POST" }), 401)
        expectStatus(await member.fetchRaw("/api/developer/tasks/unknown/run", { method: "POST" }), 403)
        expectStatus(await admin.fetchRaw("/api/developer/tasks/unknown/run", { method: "POST" }), 404)
    })

    it("returns registered task intervals, runtime state, and run history", async () => {
        const tasks = await admin.fetch<ScheduledTask[]>("/api/developer/tasks")

        expect(new Set(tasks.map(task => task.id))).toEqual(new Set([
            "scheduledTask:cleanup-media-trash",
            "scheduledTask:cleanup-old-reports",
            "scheduledTask:email-spool",
            "scheduledTask:distribute-tokens",
            "scheduledTask:expire-subscriptions",
        ]))
        for (const task of tasks) {
            expect(task.interval).toBe(600_000)
            expect(task.running).toEqual(expect.any(Boolean))
            expect(task.paused).toBe(false)
            expect(task.updatedAt).toEqual(expect.any(String))
            expect(task.updatedBy).toBeUndefined()
            expect(task.runs.length).toBeGreaterThan(0)
            expect(task.runs[0]).toMatchObject({
                trigger: expect.stringMatching(/^(startup|interval|manual)$/),
                startedAt: expect.any(String),
                completedAt: expect.any(String),
                outcome: expect.stringMatching(/^(success|failure|skipped)$/),
            })
            expect(task.runs[0]).not.toHaveProperty("durationMs")
            expect(task.runs[0]?.actor).toBeUndefined()
        }
    })

    it("restricts task controls to developers", async () => {
        expectStatus(await fetch("/api/developer/tasks"), 401)
        expectStatus(await member.fetchRaw("/api/developer/tasks"), 403)
        expectStatus(await member.fetchRaw("/api/developer/tasks/cleanup-old-reports/pause", { method: "POST" }), 403)
        expectStatus(await member.fetchRaw("/api/developer/tasks/cleanup-old-reports/resume", { method: "POST" }), 403)
        expectStatus(await member.fetchRaw("/api/developer/tasks/cleanup-old-reports/stop", { method: "POST" }), 403)
        expectStatus(await admin.fetchRaw("/api/developer/tasks/unknown/pause", { method: "POST" }), 404)
    })

    it("persists developer pause, resume, and graceful-stop controls with their actor", async () => {
        const tasks = await admin.fetch<ScheduledTask[]>("/api/developer/tasks")
        const initial = tasks.find(task => task.id === "scheduledTask:cleanup-old-reports")
        expect(initial).toBeDefined()
        if (!initial) return
        const path = `/api/developer/tasks/${initial.id}`

        try {
            const paused = await admin.fetch<ScheduledTask>(`${path}/pause`, { method: "POST" })
            expect(paused).toMatchObject({
                paused: true,
                updatedBy: { id: admin.user.id },
            })

            const persisted = await admin.fetch<ScheduledTask[]>("/api/developer/tasks")
                .then(statuses => statuses.find(task => task.id === initial.id))
            expect(persisted).toMatchObject({ paused: true, updatedBy: { id: admin.user.id } })

            const resumed = await admin.fetch<ScheduledTask>(`${path}/resume`, { method: "POST" })
            expect(resumed).toMatchObject({ paused: false, updatedBy: { id: admin.user.id } })

            const stopped = await admin.fetch<ScheduledTask>(`${path}/stop`, { method: "POST" })
            expect(stopped).toMatchObject({ paused: true, running: false })
        }
        finally {
            await admin.fetch(`${path}/${initial.paused ? "pause" : "resume"}`, { method: "POST" })
        }
    })

    it("validates and saves a registered task interval", async () => {
        const id = "scheduledTask:cleanup-media-trash"
        const path = `/api/developer/tasks/${id}/interval`
        const readTask = async () => (await admin.fetch<ScheduledTask[]>("/api/developer/tasks"))
            .find(task => task.id === id)
        const initial = await readTask()
        if (!initial) throw new Error(`Missing registered task ${id}.`)
        const update = (intervalMinutes: number) => admin.fetchRaw(path, { method: "POST", body: { intervalMinutes } })
        expectStatus(await member.fetchRaw(path, { method: "POST", body: { intervalMinutes: 30 } }), 403)
        for (const invalid of [0, 1.5, 1441]) {
            expectStatus(await update(invalid), 400)
        }
        expect((await readTask())?.interval).toBe(initial.interval)

        try {
            expectStatus(await update(20), 200)
            expect(await readTask()).toMatchObject({
                interval: 1_200_000,
                paused: initial.paused,
                updatedBy: { id: admin.user.id },
            })
        }
        finally {
            expectStatus(await update(initial.interval / 60_000), 200)
        }
    })
})
