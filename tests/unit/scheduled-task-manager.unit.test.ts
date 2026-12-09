import { afterEach, describe, expect, it, vi } from "vitest"
import { ScheduledTaskManager } from "../../server/utils/ScheduledTaskManager"

afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
})

describe("ScheduledTaskManager", () => {
    it("requires stable IDs and unique task names", () => {
        const manager = new ScheduledTaskManager()
        const callback = () => {}

        expect(() => manager.add("invalid id", "Example task", callback, 1_000)).toThrow(/ID must use lowercase kebab case/)
        expect(() => manager.add("example-task", " ", callback, 1_000)).toThrow(/name must not be empty/)
        manager.add("example-task", "Example task", callback, 1_000)
        expect(() => manager.add("example-task", "Another task", callback, 1_000)).toThrow(/already registered/)
        expect(() => manager.add("another-task", "Example task", callback, 1_000)).toThrow(/already registered/)
    })

    it("records startup and interval executions with approximate next-run times", async () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date("2026-12-08T12:00:00.000Z"))

        const manager = new ScheduledTaskManager()
        const callback = vi.fn()
        await manager.start(tasks => tasks.add("example-task", "Example task", callback, 1_000))

        let [task] = manager.getTasks()
        expect(task).toMatchObject({
            id: "example-task",
            name: "Example task",
            intervalMs: 1_000,
            running: false,
            nextRunAt: "2026-12-08T12:00:01.000Z",
            history: [{
                id: 1,
                startedAt: "2026-12-08T12:00:00.000Z",
                completedAt: "2026-12-08T12:00:00.000Z",
                taskId: "example-task",
                action: "run",
                trigger: "startup",
                actor: null,
                outcome: "success",
            }],
        })

        await vi.advanceTimersByTimeAsync(1_000)
        ;[task] = manager.getTasks()
        expect(callback).toHaveBeenCalledTimes(2)
        expect(task?.nextRunAt).toBe("2026-12-08T12:00:02.000Z")
        expect(task?.history.map(run => run.id)).toEqual([2, 1])
        expect(task?.history[0]?.durationMs).toEqual(expect.any(Number))

        await manager.stop()
        expect(manager.getTasks()[0]?.nextRunAt).toBeNull()
    })

    it("records failures without including exception details in task status", async () => {
        vi.useFakeTimers()

        const failure = new Error("sensitive provider detail")
        const log = vi.spyOn(console, "error").mockImplementation(() => {})
        const manager = new ScheduledTaskManager()
        await manager.start(tasks => tasks.add("failing-task", "Failing task", () => { throw failure }, 1_000))

        const [task] = manager.getTasks()
        expect(task?.history[0]?.outcome).toBe("failure")
        expect(JSON.stringify(task)).not.toContain("sensitive provider detail")
        expect(log).toHaveBeenCalledWith('Scheduled task "Failing task" failed.', failure)

        const actor = { id: "user:developer", name: "Developer" }
        const manualRun = await manager.runNow("failing-task", actor)
        expect(manualRun).toMatchObject({
            taskId: "failing-task",
            trigger: "manual",
            actor,
            outcome: "failure",
        })
        expect(JSON.stringify(manualRun)).not.toContain("sensitive provider detail")
        expect(log).toHaveBeenNthCalledWith(2, 'Scheduled task "Failing task" failed.', failure)

        await manager.stop()
    })

    it("runs a task manually and records the developer and outcome", async () => {
        vi.useFakeTimers()

        const callback = vi.fn()
        const manager = new ScheduledTaskManager()
        await manager.start(tasks => tasks.add("example-task", "Example task", callback, 1_000))
        const actor = { id: "user:developer", name: "Developer" }

        const run = await manager.runNow("example-task", actor)

        expect(callback).toHaveBeenCalledTimes(2)
        expect(run).toMatchObject({
            taskId: "example-task",
            action: "run",
            trigger: "manual",
            actor,
            outcome: "success",
        })
        expect(manager.getTasks()[0]?.history[0]).toEqual(run)

        await manager.stop()
    })

    it("does not start overlapping executions and bounds history per task", async () => {
        vi.useFakeTimers()

        let callCount = 0
        let finishSecondRun: (() => void) | undefined
        const callback = vi.fn(() => {
            callCount++
            if (callCount === 2) {
                return new Promise<void>(resolve => { finishSecondRun = resolve })
            }
            return Promise.resolve()
        })
        const manager = new ScheduledTaskManager()
        await manager.start(tasks => tasks.add("example-task", "Example task", callback, 1_000))

        await vi.advanceTimersByTimeAsync(1_000)
        expect(callback).toHaveBeenCalledTimes(2)
        expect(manager.getTasks()[0]?.running).toBe(true)

        const skipped = await manager.runNow("example-task", { id: "user:developer", name: "Developer" })
        expect(skipped).toMatchObject({
            trigger: "manual",
            actor: { id: "user:developer", name: "Developer" },
            outcome: "skipped",
        })

        await vi.advanceTimersByTimeAsync(1_000)
        expect(callback).toHaveBeenCalledTimes(2)
        finishSecondRun?.()
        await vi.advanceTimersByTimeAsync(0)

        for (let run = 0; run < 100; run++) {
            await vi.advanceTimersByTimeAsync(1_000)
        }

        const [task] = manager.getTasks()
        expect(callback).toHaveBeenCalledTimes(102)
        expect(task?.history).toHaveLength(100)
        expect(task?.history[0]?.id).toBe(103)

        await manager.stop()
    })
})
