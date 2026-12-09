import type { ScheduledTaskActor, ScheduledTaskRun, ScheduledTaskStatus } from "@@/shared/types"

const maxHistoryPerTask = 100

type ScheduledTask = {
    id: string
    name: string
    callback: () => void | Promise<void>
    interval: number
    pointer?: ReturnType<typeof setInterval>
    running?: Promise<ScheduledTaskRun>
    nextRunAt?: number
    history: ScheduledTaskRun[]
}

export class ScheduledTaskManager {
    private started = false
    private configured = false
    private readonly tasks: ScheduledTask[] = []
    private nextRunId = 0

    add(id: string, name: string, callback: ScheduledTask["callback"], interval: number) {
        const taskId = id.trim()
        if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(taskId)) {
            throw new RangeError("Scheduled task ID must use lowercase kebab case.")
        }
        const taskName = name.trim()
        if (!taskName) {
            throw new RangeError("Scheduled task name must not be empty.")
        }
        if (!Number.isFinite(interval) || interval <= 0) {
            throw new RangeError("Scheduled task interval must be a positive number.")
        }
        if (this.started) {
            throw new Error("Cannot add scheduled tasks after the manager has started.")
        }
        if (this.tasks.some(task => task.id === taskId || task.name === taskName)) {
            throw new Error(`Scheduled task "${taskId}" or name "${taskName}" is already registered.`)
        }

        this.tasks.push({ id: taskId, name: taskName, callback, interval, history: [] })
    }

    async start(registerTasks: (manager: ScheduledTaskManager) => void) {
        if (this.started) return

        if (!this.configured) {
            registerTasks(this)
            this.configured = true
        }

        this.started = true

        await Promise.all(this.tasks.map(task => this.run(task, "startup", null)))
        if (!this.started) return

        for (const task of this.tasks) {
            task.nextRunAt = Date.now() + task.interval
            task.pointer = setInterval(() => {
                task.nextRunAt = (task.nextRunAt ?? Date.now()) + task.interval
                void this.run(task, "interval", null)
            }, task.interval)
            const timer = task.pointer as unknown as { unref?: () => void }
            timer.unref?.()
        }
    }

    async stop() {
        this.started = false

        const runningTasks: Promise<ScheduledTaskRun>[] = []
        for (const task of this.tasks) {
            if (task.pointer) clearInterval(task.pointer)
            task.pointer = undefined
            task.nextRunAt = undefined
            if (task.running) runningTasks.push(task.running)
        }

        await Promise.allSettled(runningTasks)
    }

    async runNow(id: string, actor: ScheduledTaskActor): Promise<ScheduledTaskRun | undefined> {
        const task = this.tasks.find(task => task.id === id)
        if (!task) return undefined
        if (task.running) {
            return this.recordRun(task, Date.now(), performance.now(), "skipped", "manual", actor)
        }
        return this.run(task, "manual", actor)
    }

    getTasks(): ScheduledTaskStatus[] {
        return this.tasks.map(task => ({
            id: task.id,
            name: task.name,
            intervalMs: task.interval,
            running: task.running !== undefined,
            nextRunAt: task.nextRunAt === undefined ? null : new Date(task.nextRunAt).toISOString(),
            history: task.history.map(run => ({ ...run })),
        }))
    }

    private run(task: ScheduledTask, trigger: ScheduledTaskRun["trigger"], actor: ScheduledTaskActor | null) {
        if (task.running) return task.running

        const startedAt = Date.now()
        const startTime = performance.now()
        task.running = Promise.resolve()
            .then(task.callback)
            .then(() => this.recordRun(task, startedAt, startTime, "success", trigger, actor))
            .catch(error => {
                console.error(`Scheduled task "${task.name}" failed.`, error)
                return this.recordRun(task, startedAt, startTime, "failure", trigger, actor)
            })
            .finally(() => {
                task.running = undefined
            })

        return task.running
    }

    private recordRun(
        task: ScheduledTask,
        startedAt: number,
        startTime: number,
        outcome: ScheduledTaskRun["outcome"],
        trigger: ScheduledTaskRun["trigger"],
        actor: ScheduledTaskActor | null,
    ): ScheduledTaskRun {
        const run: ScheduledTaskRun = {
            id: ++this.nextRunId,
            taskId: task.id,
            action: "run",
            trigger,
            actor: actor ? { ...actor } : null,
            startedAt: new Date(startedAt).toISOString(),
            completedAt: new Date().toISOString(),
            durationMs: Math.max(0, Math.round(performance.now() - startTime)),
            outcome,
        }
        task.history.unshift(run)
        if (task.history.length > maxHistoryPerTask) {
            task.history.length = maxHistoryPerTask
        }
        return run
    }
}

export const scheduledTaskManager = new ScheduledTaskManager()