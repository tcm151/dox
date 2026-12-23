import type { ScheduledTask, ScheduledTaskRun } from "@@/shared/types"

export class ScheduledTaskManager {
    async initializeTask(id: string): Promise<ScheduledTask> {
        return await new DatabaseQuery()
            .addSql(`
                RETURN UPSERT ONLY $task;
            `)
            .addRecord("task", `scheduledTask:${id}`)
            .queryValue<ScheduledTask>()
    }

    async getTasks(): Promise<ScheduledTask[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, paused, interval, updatedAt, updatedBy.{id, name},
                    runs.{id, trigger, actor.{id, name, roles}, startedAt, completedAt, outcome}
                FROM scheduledTask
            `)
            .queryAll<ScheduledTask>()
    }

    async getTask(id: string): Promise<ScheduledTask | undefined> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, paused, interval, updatedAt, updatedBy.{id, name},
                    runs.{id, trigger, actor.{id, name, roles}, startedAt, completedAt, outcome}
                FROM ONLY $task
            `)
            .addRecord("task", id)
            .queryValue<ScheduledTask | undefined>()
    }

    async isPaused(id: string): Promise<boolean> {
        return await new DatabaseQuery()
            .addSql(`
                RETURN $task.paused;
            `)
            .addRecord("task", id)
            .queryValue<boolean>()
    }

    async pause(id: string, actorId: string) {
        await new DatabaseQuery()
            .addSql(`
                UPDATE ONLY $task SET
                    paused = true,
                    updatedAt = time::now(),
                    updatedBy = $actor;
            `)
            .addRecord("task", id)
            .addRecord("actor", actorId)
            .execute()
    }

    async resume(id: string, actorId: string) {
        await new DatabaseQuery()
            .addSql(`
                UPDATE ONLY $task SET
                    paused = false,
                    updatedAt = time::now(),
                    updatedBy = $actor;
            `)
            .addRecord("task", id)
            .addRecord("actor", actorId)
            .execute()
    }

    async updateInterval(id: string, interval: number, actorId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                UPDATE ONLY $task SET
                    interval = $interval,
                    updatedAt = time::now(),
                    updatedBy = $actor;
            `)
            .addRecord("task", id)
            .addParameter("interval", interval)
            .addRecord("actor", actorId)
            .queryValue<ScheduledTask>()
    }

    async addRun(id: string, run: ScheduledTaskRun): Promise<ScheduledTaskRun> {
        return await new DatabaseQuery()
            .addSql(`
                UPDATE ONLY $task SET
                    runs = runs.prepend({
                        id: $id,
                        trigger: $trigger,
                        actor: $actor,
                        startedAt: $startedAt,
                        completedAt: time::now(),
                        outcome: $outcome
                    }).slice(0, 100)

                RETURN AFTER.runs.first().{
                    id, trigger, actor.{id, name, roles}, startedAt, completedAt, outcome
                };
            `)
            .addTransaction()
            .addRecord("task", id)
            .addParameter("id", run.id)
            .addParameter("trigger", run.trigger)
            .addRecord("actor", run.actor?.id)
            .addParameter("outcome", run.outcome)
            .addDatetime("startedAt", run.startedAt)
            .queryValue<ScheduledTaskRun>()
    }
}

export const scheduledTaskManager = new ScheduledTaskManager()
