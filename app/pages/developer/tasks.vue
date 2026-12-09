<script setup lang="ts">
import type { ScheduledTaskRun, ScheduledTaskStatus } from "@@/shared/types"
import Tag from "~/components/system/tags/Tag.vue"

const hints = useHints()

const { data: tasks, pending, error, refresh } = await useAuthenticatedDatasource<ScheduledTaskStatus[]>("/api/developer/scheduled-tasks")
const confirmingTaskId = ref<string>()
const processingTaskId = ref<string>()

function formatInterval(intervalMs: number) {
    const units = [
        { size: 86_400_000, label: "day" },
        { size: 3_600_000, label: "hour" },
        { size: 60_000, label: "minute" },
        { size: 1_000, label: "second" },
        { size: 1, label: "millisecond" },
    ]
    const unit = units.find(candidate => intervalMs % candidate.size === 0) ?? { size: 1, label: "millisecond" }
    const amount = intervalMs / unit.size
    return `Every ${amount} ${unit.label}${amount === 1 ? "" : "s"}`
}

function formatDuration(durationMs: number) {
    return durationMs < 1_000 ? `${durationMs} ms` : `${(durationMs / 1_000).toFixed(1)} s`
}

function outcomeLabel(outcome: ScheduledTaskRun["outcome"]) {
    if (outcome === "success") return "Succeeded"
    if (outcome === "failure") return "Failed"
    return "Skipped"
}

function outcomeType(outcome: ScheduledTaskRun["outcome"]) {
    if (outcome === "success") return "positive"
    if (outcome === "failure") return "negative"
    return "warning"
}

function runLabel(run: ScheduledTaskRun) {
    if (run.trigger === "manual") return `Manual run by ${run.actor?.name ?? "unknown user"}`
    return run.trigger === "startup" ? "Startup" : "Scheduled"
}

async function runTaskNow(task: ScheduledTaskStatus) {
    if (processingTaskId.value || task.running) return

    processingTaskId.value = task.id
    confirmingTaskId.value = undefined
    try {
        const run = await useApi<ScheduledTaskRun>(`/api/developer/scheduled-tasks/${task.id}/run`, { method: "POST" })
        await refresh()
        if (run.outcome === "success") {
            hints.addSuccess(`${task.name} completed successfully.`)
        }
        else if (run.outcome === "failure") {
            hints.addError(`${task.name} failed. See server logs for details.`)
        }
        else {
            hints.addError(`${task.name} is already running; no second run started.`)
        }
    }
    catch (error) {
        hints.addError(`Unable to run ${task.name}.`, error)
    }
    finally {
        processingTaskId.value = undefined
    }
}
</script>

<template>
    <article class="content-width column g-2 p-4">
        <header class="row wrap inline between g-2">
            <h1>Scheduled Tasks</h1>
            <ButtonSpinner class="primary" :loading="pending" @click="refresh()">
                <i class="fa-solid fa-rotate" aria-hidden="true"></i>
                <span>Refresh</span>
            </ButtonSpinner>
        </header>
        <p class="box info p-4" role="note">
            Tasks run once during startup, then at their configured interval. Status and the latest 100 completed runs per task are kept in this process and reset on restart.
            Next-run times are approximate interval ticks and may be skipped while a task is still running.
        </p>
        <p v-if="pending" class="box info p-4" role="status">Loading scheduled tasks...</p>
        <section v-else-if="error" class="box empty-state" role="alert">
            <p>Unable to load scheduled task status.</p>
        </section>
        <section v-else-if="tasks?.length === 0" class="box empty-state" aria-live="polite">
            <p>No scheduled tasks are registered.</p>
        </section>
        <section v-else-if="tasks" class="column g-2" aria-label="Scheduled task list">
            <article v-for="task in tasks" :key="task.id" class="box column g-2 p-4">
                <header class="row wrap inline between g-2">
                    <h2>{{ task.name }}</h2>
                    <div class="row wrap inline g-1">
                        <ButtonSpinner v-if="confirmingTaskId !== task.id" class="secondary" :disabled="processingTaskId !== undefined || task.running" :aria-label="`Run ${task.name} now`" @click="confirmingTaskId = task.id">
                            Run
                        </ButtonSpinner>
                        <template v-else>
                            <ButtonSpinner class="warning" :loading="processingTaskId === task.id" :disabled="processingTaskId !== undefined || task.running" @click="runTaskNow(task)">
                                Confirm
                            </ButtonSpinner>
                            <ButtonSpinner class="secondary" :disabled="processingTaskId !== undefined" @click="confirmingTaskId = undefined">
                                Cancel
                            </ButtonSpinner>
                        </template>
                    </div>
                </header>
                <p v-if="confirmingTaskId === task.id" class="box warning p-3" role="note">
                    Run this task now? It may send queued email, process records, or delete eligible media.
                </p>
                <div class="row fill  g-1">
                    <Tag :type="task.running ? 'warning' : 'positive'" :label="task.running ? 'Running' : task.nextRunAt ? 'Scheduled' : 'Stopped'" />
                    <Tag class="link" :label="formatInterval(task.intervalMs)" />
                    <Tag class="link" v-if="task.nextRunAt">
                        <time :datetime="task.nextRunAt">Next run in {{ formatDate(task.nextRunAt) }}</time>
                    </Tag>
                </div>
                <!-- <div class="column g-1">
                    <p><strong>Interval:</strong> {{ formatInterval(task.intervalMs) }}</p>
                    <p>
                        <strong>Approximate next run: </strong>
                        <time v-if="task.nextRunAt" :datetime="task.nextRunAt">
                            {{ formatAs("datetime", task.nextRunAt) }} (in {{ formatDate(task.nextRunAt) }})
                        </time>
                        <span v-else>Not scheduled</span>
                    </p>
                    <div v-if="task.history[0]" class="row wrap inline g-1">
                        <strong>Last result:</strong>
                        <Tag :type="outcomeType(task.history[0].outcome)" :label="outcomeLabel(task.history[0].outcome)" />
                        <span>{{ formatDuration(task.history[0].durationMs) }}</span>
                    </div>
                    <p v-else><strong>Last result:</strong> No recorded runs in this process.</p>
                </div> -->
                <section class="column g-1" :aria-label="`Run history for ${task.name}`">
                    <ol v-if="task.history.length" class="column g-1">
                        <li v-for="run in task.history" :key="run.id" class="row wrap inline g-1">
                            <Tag width="8rem" :type="outcomeType(run.outcome)" :label="outcomeLabel(run.outcome)" />
                            <Tag type="info f-1" :label="runLabel(run)" />
                            <DurationTag :time="run.startedAt" />
                            <Tag type="link" icon="fa-stopwatch" :label="formatDuration(run.durationMs)" />
                        </li>
                    </ol>
                    <p v-else>No recorded runs in this process.</p>
                </section>
            </article>
        </section>
    </article>
</template>
