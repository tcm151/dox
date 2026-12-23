<script setup lang="ts">
import type { ScheduledTask, ScheduledTaskRun } from "@@/shared/types"
import { rules } from "@@/shared/utils/Validator"
import Tag from "~/components/system/tags/Tag.vue"

const hints = useHints()
const events = useEvents()
const { data: tasks, pending, error, refresh } = await useAuthenticatedDatasource<ScheduledTask[]>("/api/developer/tasks")

const processingTaskId = ref<string>()
const intervalDraft = ref<{ id: string, minutes: number | string }>()

function editInterval(task: ScheduledTask) {
    intervalDraft.value = { id: task.id, minutes: task.interval / 60_000 }
}

async function saveInterval() {
    const draft = intervalDraft.value
    if (!draft || processingTaskId.value) return

    const validation = useValidation()
        .match(draft.minutes, rules.scheduledTask.intervalMinutes, "Interval in minutes")

    if (!validation.report()) return

    processingTaskId.value = draft.id
    try {
        await useApi<ScheduledTask>(`/api/developer/tasks/${draft.id}/interval`, {
            method: "POST",
            body: { intervalMinutes: draft.minutes },
        })
        intervalDraft.value = undefined
        await refresh()
        hints.addSuccess("Task interval saved.")
    }
    catch (error) {
        hints.addHttpError(error, "Unable to update the task interval.")
    }
    finally {
        processingTaskId.value = undefined
    }
}

const showHistory = ref<string[]>([])
function toggleHistory(task: ScheduledTask) {
    const index = showHistory.value.indexOf(task.id)
    if (index === -1) showHistory.value.push(task.id)
    else showHistory.value.splice(index, 1)
}

function formatInterval(intervalMs: number) {
    const units = [
        { size: 86_400_000, label: "d" },
        { size: 3_600_000, label: "h" },
        { size: 60_000, label: "m" },
        { size: 1_000, label: "s" },
        { size: 1, label: "ms" },
    ]
    const unit = units.find(candidate => intervalMs % candidate.size === 0) ?? { size: 1, label: "ms" }
    const amount = intervalMs / unit.size
    return `${amount}${unit.label}`
}

function formatDuration(started: string | Date, completed?: string | Date) {
    const durationMs = new Date(completed ?? Date.now()).getTime() - new Date(started).getTime()
    return durationMs < 1_000 ? `${durationMs} ms` : `${(durationMs / 1_000).toFixed(1)} s`
}

function estimatedNextRun(task: ScheduledTask) {
    const lastRun = task.runs.at(0)?.completedAt
    const lastActivity = Math.max(
        Date.parse(task.updatedAt),
        Date.parse(lastRun ?? task.updatedAt),
    )
    return `Next in ${formatDate(new Date(lastActivity + task.interval).toISOString())}`
}

function getTaskName(id: string) {
    return id.replaceAll("-", " ").split(":")[1]!
}

function outcomeType(outcome: ScheduledTaskRun["outcome"]) {
    if (outcome === "success") return "positive"
    if (outcome === "failure") return "negative"
    return "warning"
}

async function updateTask(task: ScheduledTask, action: "pause" | "resume") {
    if (processingTaskId.value) return

    processingTaskId.value = task.id
    try {
        await useApi<ScheduledTask>(`/api/developer/tasks/${task.id}/${action}`, { method: "POST" })
        await refresh()
        const message = action === "pause" ? `${task.id} paused.` : `${task.id} resumed.`
        hints.addSuccess(message)
    }
    catch (error) {
        hints.addError(`Unable to ${action} ${task.id}.`, error)
    }
    finally {
        processingTaskId.value = undefined
    }
}

async function runTaskNow(task: ScheduledTask) {
    if (processingTaskId.value) return

    processingTaskId.value = task.id
    try {
        await useApi<ScheduledTaskRun>(`/api/developer/tasks/${task.id}/run`, { method: "POST" })
        await refresh()
    }
    catch (error) {
        hints.addError(`Unable to run ${task.id}.`, error)
    }
    finally {
        processingTaskId.value = undefined
    }
}

function confirmTaskRun(task: ScheduledTask) {
    events.publish(Trigger.showPopup, {
        title: "Confirm Scheduled Task Run",
        message: `Run ${getTaskName(task.id)} now? This may send queued email, process records, or delete eligible media.`,
        accept: () => runTaskNow(task),
    })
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
        <p v-if="pending" class="box info p-4" role="status">
            Loading scheduled tasks...
        </p>
        <section v-else-if="error" class="box empty-state" role="alert">
            <p>Unable to load scheduled task status.</p>
        </section>
        <section v-else-if="tasks?.length === 0" class="box empty-state" aria-live="polite">
            <p>No scheduled tasks are registered.</p>
        </section>
        <section v-else-if="tasks" class="column g-2" aria-label="Scheduled task list">
            <article v-for="task in tasks" :key="task.id" class="box column g-1 p-4">
                <header class="row wrap inline between g-2 mb-1">
                    <h2 class="capitalize">{{ getTaskName(task.id) }}</h2>
                    <div class="row wrap inline g-1">
                        <button class="secondary small" type="button" :disabled="processingTaskId !== undefined" :aria-label="`Edit interval for ${getTaskName(task.id)}`" @click="editInterval(task)">
                            <i class="fa-solid fa-clock" aria-hidden="true"></i>
                        </button>
                        <ButtonSpinner class="secondary small" :disabled="processingTaskId !== undefined" :aria-label="`Run ${getTaskName(task.id)} now`" @click="confirmTaskRun(task)">
                            <i class="fa-solid fa-forward-step" aria-hidden="true"></i>
                        </ButtonSpinner>
                        <ButtonSpinner class="secondary small" :loading="processingTaskId === task.id" :disabled="processingTaskId !== undefined" :aria-label="`${task.paused ? 'Resume' : 'Pause'} ${getTaskName(task.id)}`" @click="updateTask(task, task.paused ? 'resume' : 'pause')">
                            <i v-if="task.paused" class="fa-solid fa-play" aria-hidden="true"></i>
                            <i v-else class="fa-solid fa-pause" aria-hidden="true"></i>
                        </ButtonSpinner>
                    </div>
                </header>
                <div v-if="intervalDraft?.id === task.id" class="row wrap inline g-1 mb-1">
                    <label class="field row g-1">
                        <span>Interval in Minutes</span>
                        <input type="number" v-bind="rules.scheduledTask.intervalMinutes.html" :disabled="processingTaskId !== undefined" v-model.number="intervalDraft.minutes">
                    </label>
                    <ButtonSpinner class="secondary small" :loading="processingTaskId === task.id" :disabled="processingTaskId !== undefined" @click="saveInterval">
                        Save Interval
                    </ButtonSpinner>
                    <button class="secondary small" type="button" :disabled="processingTaskId !== undefined" @click="intervalDraft = undefined">
                        Cancel
                    </button>
                </div>
                <div class="row g-1">
                    <Tag class="f-1 b-0" :type="task.paused ? 'warning' : 'positive'" :label="task.paused ? 'Paused' : 'Scheduled'" />
                    <Tag class="secondary f-1 b-0" :label="`Every ${formatInterval(task.interval)}`" />
                    <Tag v-if="!task.paused" class="secondary f-1 b-0" :label="estimatedNextRun(task)" />
                    <button class="tag secondary" type="button" :aria-label="`${showHistory.includes(task.id) ? 'Hide' : 'Show'} history for ${task.id}`" @click="toggleHistory(task)">
                        <i class="fa-solid" :class="showHistory.includes(task.id) ? 'fa-angles-up' : 'fa-angles-down'" aria-hidden="true"></i>
                    </button>
                </div>
                <CollapseTransition>
                    <section v-if="showHistory.includes(task.id)" class="column g-1" :aria-label="`Run history for ${task.id}`">
                        <ol v-if="task.runs.length" class="column g-1">
                            <li v-for="run in task.runs" :key="run.id" class="row wrap inline g-1">
                                <Tag class="capitalize" width="8rem" :type="outcomeType(run.outcome)" :label="run.outcome" />
                                <Tag type="info capitalize f-1" :label="run.trigger" />
                                <Tag type="link" width="4rem" :label="formatDuration(run.startedAt, run.completedAt)" />
                                <DurationTag width="4rem" :time="run.startedAt" />
                            </li>
                        </ol>
                        <p v-else>No recorded runs.</p>
                    </section>
                </CollapseTransition>
            </article>
        </section>
    </article>
</template>
