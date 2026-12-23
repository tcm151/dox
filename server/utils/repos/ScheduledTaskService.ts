import type { User, ScheduledTask, ScheduledTaskRun } from "@@/shared/types"
import { ScheduledTaskManager } from "./ScheduledTaskManager"
import { randomUUID } from "node:crypto"

interface RuntimeTask extends ScheduledTask {
    callback: () => void | Promise<void>
    pointer?: ReturnType<typeof setInterval>
    promise?: Promise<ScheduledTaskRun>
    update?: Promise<ScheduledTask>
    stopping: boolean
    counter: number
}

export class ScheduledTaskService {
    private started = false
    private configured = false
    private readonly tasks: RuntimeTask[] = []
    private readonly manager: ScheduledTaskManager

    constructor(manager?: ScheduledTaskManager) {
        this.manager = manager ?? new ScheduledTaskManager()
    }

    async add(id: string, callback: RuntimeTask["callback"]) {
        const taskId = id.trim()
        if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(taskId)) {
            throw new RangeError("Scheduled task ID must use lowercase kebab case.")
        }
        if (this.started) {
            throw new Error("Cannot add scheduled tasks after the manager has started.")
        }
        if (this.tasks.some(task => task.id === taskId || task.id === `scheduledTask:${taskId}`)) {
            throw new Error(`Scheduled task "${taskId}" is already registered.`)
        }

        const task = await this.manager.initializeTask(taskId)

        this.tasks.push({
            ...task,
            callback,
            stopping: false,
            counter: 0,
        })
    }

    async start(registerTasks: (service: ScheduledTaskService) => Promise<void>) {
        if (this.started) return

        if (!this.configured) {
            await registerTasks(this)
            this.configured = true
        }
        this.started = true
        const active = this.tasks.filter(task => !task.paused && !this.hasRecentRun(task))
        await Promise.all(active.map(task => this.run(task, "startup")))
        if (!this.started) return

        for (const task of this.tasks) {
            this.scheduleInterval(task)
        }
    }

    async stop() {
        this.started = false

        const runningTasks: Promise<ScheduledTaskRun>[] = []
        for (const task of this.tasks) {
            task.counter++
            if (task.pointer) clearInterval(task.pointer)
            task.pointer = undefined
            if (task.promise) runningTasks.push(task.promise)
        }

        const results = await Promise.allSettled(runningTasks)
        const failedRun = results.find(result => result.status === "rejected")
        if (failedRun?.status === "rejected") {
            throw failedRun.reason
        }
    }

    async runNow(id: string, actor: User): Promise<ScheduledTaskRun> {
        const task = this.requireTask(id)

        if (task.stopping || task.promise) {
            return this.manager.addRun(task.id, {
                id: randomUUID(),
                trigger: "manual",
                actor,
                startedAt: new Date().toISOString(),
                outcome: "skipped",
            })
        }
        return this.run(task, "manual", actor)
    }

    async pause(id: string, actor: User): Promise<ScheduledTask> {
        const task = this.requireTask(id)
        task.counter++
        await this.manager.pause(id, actor.id)
        task.counter++
        task.paused = true
        return await this.getTaskStatus(id)
    }

    async resume(id: string, actor: User): Promise<ScheduledTask> {
        this.requireTask(id)
        await this.manager.resume(id, actor.id)
        return await this.getTaskStatus(id)
    }

    async updateInterval(id: string, intervalMinutes: number, actor: User): Promise<ScheduledTask> {
        const task = this.requireTask(id)
        const interval = intervalMinutes * 60_000
        const update = async () => {
            if (task.interval !== interval) {
                await this.manager.updateInterval(task.id, interval, actor.id)
                task.interval = interval
                if (this.started) this.scheduleInterval(task)
            }
            return await this.getTaskStatus(task.id)
        }

        const pending = task.update ? task.update.then(update, update) : update()
        task.update = pending
        try {
            return await pending
        }
        finally {
            if (task.update === pending) task.update = undefined
        }
    }

    async stopTask(id: string, actor: User): Promise<ScheduledTask> {
        const task = this.requireTask(id)

        task.stopping = true
        task.counter++
        try {
            await this.manager.pause(id, actor.id)
            task.paused = true
            if (task.promise) await task.promise
            return await this.getTaskStatus(task.id)
        }
        finally {
            task.stopping = false
        }
    }

    async getTasks(): Promise<ScheduledTask[]> {
        const runtimeTasks = new Map(this.tasks.map(task => [task.id, task]))
        return (await this.manager.getTasks()).map(task => {
            const runtime = runtimeTasks.get(task.id)
            return {
                ...task,
                running: runtime ? runtime.promise !== undefined : undefined,
            }
        })
    }

    private requireTask(id: string): RuntimeTask {
        const task = this.tasks.find(task => task.id === id)
        if (!task) {
            throw httpError(404, "Scheduled task not found.")
        }
        return task
    }

    private async getTaskStatus(id: string): Promise<ScheduledTask> {
        const task = (await this.getTasks()).find(task => task.id === id)
        if (!task) {
            throw httpError(404, "Scheduled task not found.")
        }
        return task
    }

    private async handleIntervalRun(task: RuntimeTask) {
        if (!this.started || task.stopping) return

        const counter = task.counter
        const paused = await this.manager.isPaused(task.id)
        if (!this.started || task.stopping || counter !== task.counter) return

        task.paused = paused
        if (task.paused || task.promise) return
        await this.run(task, "interval")
    }

    private hasRecentRun(task: RuntimeTask) {
        const lastRun = task.runs[0]
        const completedAt = Date.parse(lastRun?.completedAt ?? lastRun?.startedAt ?? "")
        return Number.isFinite(completedAt) && Date.now() - completedAt < task.interval
    }

    private scheduleInterval(task: RuntimeTask) {
        if (task.pointer) clearInterval(task.pointer)
        const runInterval = () => {
            void this.handleIntervalRun(task).catch(error => {
                console.error(`Scheduled task ${task.id} interval processing failed.`, error)
            })
        }

        task.pointer = setInterval(runInterval, task.interval)
        task.pointer.unref?.()
    }

    private run(task: RuntimeTask, trigger: ScheduledTaskRun["trigger"], actor?: User): Promise<ScheduledTaskRun> {
        if (task.promise) return task.promise

        task.promise = Promise.resolve()
            .then(async () => {
                const startedAt = new Date().toISOString()
                let outcome: ScheduledTaskRun["outcome"] = "success"
                try {
                    await task.callback()
                }
                catch (error) {
                    console.error(`Scheduled task ${task.id} failed.`, error)
                    outcome = "failure"
                }
                const recordedRun = await this.manager.addRun(task.id, {
                    id: randomUUID(),
                    trigger,
                    actor,
                    startedAt,
                    outcome,
                })
                task.runs = [recordedRun, ...task.runs].slice(0, 100)
                return recordedRun
            })
            .finally(() => {
                task.promise = undefined
            })

        return task.promise
    }
}

export const scheduledTaskService = new ScheduledTaskService()
