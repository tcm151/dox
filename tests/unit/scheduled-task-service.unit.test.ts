import { afterEach, describe, expect, it, vi } from "vitest"
import type { User, ScheduledTask, ScheduledTaskRun } from "../../shared/types"
import { stubDatabaseQuery } from "../utils/test-database-query"
import { ScheduledTaskManager } from "../../server/utils/repos/ScheduledTaskManager"
import { ScheduledTaskService } from "../../server/utils/repos/ScheduledTaskService"

function createPersistence(interval = 1_000, initialRuns: ScheduledTaskRun[] = []) {
    const records = new Map<string, ScheduledTask>()
    let nextPausedRead: (() => Promise<boolean>) | undefined
    const now = () => new Date(Date.now()).toISOString()
    const clone = (task: ScheduledTask): ScheduledTask => ({
        ...task,
        runs: task.runs.map(run => ({ ...run })),
    })

    const manager: ScheduledTaskManager = {
        async initializeTask(id) {
            const key = `scheduledTask:${id}`
            let task = records.get(key)
            if (!task) {
                task = {
                    id: key,
                    paused: false,
                    interval,
                    updatedAt: now(),
                    runs: initialRuns.map(run => ({ ...run })),
                }
                records.set(key, task)
            }
            return clone(task)
        },
        async getTasks() {
            return [...records.values()].map(clone)
        },
        async getTask(id) {
            const task = records.get(id)
            return task ? clone(task) : undefined
        },
        async isPaused(id) {
            if (nextPausedRead) {
                const read = nextPausedRead
                nextPausedRead = undefined
                return await read()
            }
            return records.get(id)?.paused ?? false
        },
        async pause(id, actorId) {
            const task = records.get(id)
            if (!task) throw new Error(`Missing task ${id}.`)
            task.paused = true
            task.updatedAt = now()
            task.updatedBy = { id: actorId, name: "Developer" }
        },
        async resume(id, actorId) {
            const task = records.get(id)
            if (!task) throw new Error(`Missing task ${id}.`)
            task.paused = false
            task.updatedAt = now()
            task.updatedBy = { id: actorId, name: "Developer" }
        },
        async updateInterval(id, interval, actorId) {
            const task = records.get(id)
            if (!task) throw new Error(`Missing task ${id}.`)
            task.interval = interval
            task.updatedAt = now()
            task.updatedBy = { id: actorId, name: "Developer" }
        },
        async addRun(id, run: ScheduledTaskRun) {
            const task = records.get(id)
            if (!task) throw new Error(`Missing task ${id}.`)
            const storedRun = { ...run, completedAt: now() }
            task.runs = [storedRun, ...task.runs].slice(0, 100)
            return storedRun
        },
    }

    return {
        manager,
        setNextPausedRead(read: () => Promise<boolean>) {
            nextPausedRead = read
        },
    }
}

afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
})

describe("ScheduledTaskService", () => {
    it("reads the pause flag with a scalar query result", async () => {
        const databaseCalls = stubDatabaseQuery({ queryValue: () => false })
        const manager = new ScheduledTaskManager()

        await expect(manager.isPaused("scheduledTask:example-task")).resolves.toBe(false)
        expect(databaseCalls[0]?.sql).toContain("RETURN $task.paused")
    })

    it("validates task IDs and rejects duplicate registrations", async () => {
        const service = new ScheduledTaskService(createPersistence().manager)
        const callback = () => {}

        await expect(service.add("invalid id", callback)).rejects.toThrow(/ID must use lowercase kebab case/)
        await service.add("example-task", callback)
        await expect(service.add("example-task", callback)).rejects.toThrow(/already registered/)
    })

    it("runs once at startup and records interval executions with runtime status", async () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date("2026-12-08T12:00:00.000Z"))

        const service = new ScheduledTaskService(createPersistence().manager)
        const callback = vi.fn()
        await service.start(tasks => tasks.add("example-task", callback))

        let [task] = await service.getTasks()
        expect(task).toMatchObject({
            id: "scheduledTask:example-task",
            interval: 1_000,
            running: false,
            paused: false,
            runs: [{
                startedAt: "2026-12-08T12:00:00.000Z",
                completedAt: "2026-12-08T12:00:00.000Z",
                trigger: "startup",
                outcome: "success",
            }],
        })

        await vi.advanceTimersByTimeAsync(1_000)
        ;[task] = await service.getTasks()
        expect(callback).toHaveBeenCalledTimes(2)
        expect(task?.runs).toHaveLength(2)

        await service.stop()
    })

    it("records ten consecutive interval executions", async () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date("2026-12-08T12:00:00.000Z"))

        const service = new ScheduledTaskService(createPersistence(600_000).manager)
        const callback = vi.fn()
        await service.start(tasks => tasks.add("example-task", callback))

        try {
            await vi.advanceTimersByTimeAsync(6_000_000)

            const [task] = await service.getTasks()
            const intervalRuns = task?.runs.filter(run => run.trigger === "interval") ?? []
            expect(callback).toHaveBeenCalledTimes(11)
            expect(intervalRuns).toHaveLength(10)
            expect(new Set(intervalRuns.map(run => run.id)).size).toBe(10)
        }
        finally {
            await service.stop()
        }
    })

    it("replaces the old timer without starting a second run while work is in flight", async () => {
        vi.useFakeTimers()
        const { manager } = createPersistence(60_000)
        const service = new ScheduledTaskService(manager)
        let finishRun: (() => void) | undefined
        const callback = vi.fn()
            .mockImplementationOnce(() => undefined)
            .mockImplementationOnce(() => new Promise<void>(resolve => { finishRun = resolve }))
        await service.start(tasks => tasks.add("example-task", callback))

        try {
            await vi.advanceTimersByTimeAsync(60_000)
            expect(callback).toHaveBeenCalledTimes(2)
            const actor = { id: "user:developer", name: "Developer" } as User
            const updated = await service.updateInterval("scheduledTask:example-task", 2, actor)
            expect(updated).toMatchObject({ interval: 120_000, running: true, updatedBy: { id: actor.id } })

            await vi.advanceTimersByTimeAsync(120_000)
            expect(callback).toHaveBeenCalledTimes(2)
            finishRun?.()
            await vi.advanceTimersByTimeAsync(0)
            await vi.advanceTimersByTimeAsync(119_999)
            expect(callback).toHaveBeenCalledTimes(2)
            await vi.advanceTimersByTimeAsync(1)
            expect(callback).toHaveBeenCalledTimes(3)

            await service.stop()
            const restarted = new ScheduledTaskService(manager)
            const afterRestart = vi.fn()
            await restarted.start(tasks => tasks.add("example-task", afterRestart))
            try {
                await vi.advanceTimersByTimeAsync(119_999)
                expect(afterRestart).not.toHaveBeenCalled()
                await vi.advanceTimersByTimeAsync(1)
                expect(afterRestart).toHaveBeenCalledTimes(1)
            }
            finally {
                await restarted.stop()
            }
        }
        finally {
            finishRun?.()
            await service.stop()
        }
    })

    it("records failures without exposing exception details in task status", async () => {
        vi.useFakeTimers()

        const failure = new Error("sensitive provider detail")
        const log = vi.spyOn(console, "error").mockImplementation(() => {})
        const service = new ScheduledTaskService(createPersistence().manager)
        await service.start(tasks => tasks.add("failing-task", () => { throw failure }))

        const [task] = await service.getTasks()
        expect(task?.runs[0]?.outcome).toBe("failure")
        expect(JSON.stringify(task)).not.toContain("sensitive provider detail")
        expect(log).toHaveBeenCalledWith("Scheduled task scheduledTask:failing-task failed.", failure)

        const actor = { id: "user:developer", name: "Developer" } as User
        const manualRun = await service.runNow("scheduledTask:failing-task", actor)
        expect(manualRun).toMatchObject({ trigger: "manual", actor, outcome: "failure" })
        expect(JSON.stringify(manualRun)).not.toContain("sensitive provider detail")
        expect(log).toHaveBeenNthCalledWith(2, "Scheduled task scheduledTask:failing-task failed.", failure)

        await service.stop()
    })

    it("allows manual runs while paused and persists pause and resume actors", async () => {
        vi.useFakeTimers()

        const callback = vi.fn()
        const service = new ScheduledTaskService(createPersistence().manager)
        await service.start(tasks => tasks.add("example-task", callback))
        const actor = { id: "user:developer", name: "Developer" } as User

        const paused = await service.pause("scheduledTask:example-task", actor)
        expect(paused).toMatchObject({ paused: true, updatedBy: { id: actor.id } })
        await vi.advanceTimersByTimeAsync(1_000)
        expect(callback).toHaveBeenCalledTimes(1)

        await service.runNow("scheduledTask:example-task", actor)
        expect(callback).toHaveBeenCalledTimes(2)

        const resumed = await service.resume("scheduledTask:example-task", actor)
        expect(resumed).toMatchObject({ paused: false, updatedBy: { id: actor.id } })

        await service.stop()
    })

    it("does not start an interval run from a stale pause check after pausing", async () => {
        vi.useFakeTimers()

        let resolvePauseRead: ((paused: boolean) => void) | undefined
        const persistence = createPersistence()
        const service = new ScheduledTaskService(persistence.manager)
        const callback = vi.fn()
        await service.start(tasks => tasks.add("example-task", callback))
        persistence.setNextPausedRead(() => new Promise(resolve => { resolvePauseRead = resolve }))

        vi.advanceTimersByTime(1_000)
        if (!resolvePauseRead) throw new Error("The interval pause check did not start.")
        const paused = await service.pause("scheduledTask:example-task", { id: "user:admin", name: "Admin" } as User)
        expect(paused.paused).toBe(true)

        resolvePauseRead(false)
        await vi.advanceTimersByTimeAsync(0)
        expect(callback).toHaveBeenCalledTimes(1)
        await service.stop()
    })

    it("skips startup after a recent run and waits a full interval before recurring", async () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date("2026-12-08T12:00:00.000Z"))

        const persistence = createPersistence(10_000)
        const firstCallback = vi.fn()
        const firstService = new ScheduledTaskService(persistence.manager)
        await firstService.start(tasks => tasks.add("example-task", firstCallback))
        await firstService.stop()

        await vi.advanceTimersByTimeAsync(9_000)
        const nextCallback = vi.fn()
        const nextService = new ScheduledTaskService(persistence.manager)
        await nextService.start(tasks => tasks.add("example-task", nextCallback))

        expect(nextCallback).not.toHaveBeenCalled()
        await vi.advanceTimersByTimeAsync(9_999)
        expect(nextCallback).not.toHaveBeenCalled()
        await vi.advanceTimersByTimeAsync(1)
        expect(nextCallback).toHaveBeenCalledTimes(1)
        expect((await nextService.getTasks())[0]?.runs[0]?.trigger).toBe("interval")
        await nextService.stop()
    })

    it("also skips startup after a recent interval run", async () => {
        vi.useFakeTimers()
        const now = "2026-12-08T12:00:00.000Z"
        vi.setSystemTime(new Date(now))

        const persistence = createPersistence(10_000, [{
            id: "run-interval",
            trigger: "interval",
            startedAt: now,
            completedAt: now,
            outcome: "success",
        }])
        const callback = vi.fn()
        const service = new ScheduledTaskService(persistence.manager)
        await service.start(tasks => tasks.add("example-task", callback))

        expect(callback).not.toHaveBeenCalled()
        expect((await service.getTasks())[0]?.runs[0]?.trigger).toBe("interval")
        await vi.advanceTimersByTimeAsync(10_000)
        expect(callback).toHaveBeenCalledTimes(1)
        expect((await service.getTasks())[0]?.runs[0]?.trigger).toBe("interval")
        await service.stop()
    })

    it("waits for in-flight work when gracefully stopping a task", async () => {
        vi.useFakeTimers()
        let finishRun: (() => void) | undefined
        let callCount = 0
        const callback = vi.fn(() => {
            callCount++
            if (callCount === 2) return new Promise<void>(resolve => { finishRun = resolve })
            return Promise.resolve()
        })
        const service = new ScheduledTaskService(createPersistence().manager)
        await service.start(tasks => tasks.add("example-task", callback))

        await vi.advanceTimersByTimeAsync(1_000)
        expect((await service.getTasks())[0]?.running).toBe(true)

        let stopped = false
        const stopping = service.stopTask("scheduledTask:example-task", { id: "user:admin", name: "Admin" } as User)
            .then(status => {
                stopped = true
                return status
            })
        await vi.advanceTimersByTimeAsync(0)
        expect(stopped).toBe(false)

        finishRun?.()
        const status = await stopping
        expect(status).toMatchObject({ paused: true, running: false })
        expect(stopped).toBe(true)
        await service.stop()
    })

    it("does not start an interval run from a stale pause check after stopping", async () => {
        vi.useFakeTimers()

        let resolvePauseRead: ((paused: boolean) => void) | undefined
        const persistence = createPersistence()
        const service = new ScheduledTaskService(persistence.manager)
        const callback = vi.fn()
        await service.start(tasks => tasks.add("example-task", callback))
        persistence.setNextPausedRead(() => new Promise(resolve => { resolvePauseRead = resolve }))

        await vi.advanceTimersByTimeAsync(1_000)
        const stopped = await service.stopTask("scheduledTask:example-task", { id: "user:admin", name: "Admin" } as User)
        expect(stopped?.paused).toBe(true)

        resolvePauseRead?.(false)
        await Promise.resolve()
        expect(callback).toHaveBeenCalledTimes(1)
        await service.stop()
    })
})
