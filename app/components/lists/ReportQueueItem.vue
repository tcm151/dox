<script setup lang="ts">
import type { Report } from "@@/shared/types"
import { getCommentDiscussionPath, getRecordContextPath } from "@@/shared/utils/recordContext"

const props = defineProps<{
    report: Report
}>()

const emit = defineEmits<{
    (event: "refresh"): void
}>()

const hints = useHints()
const session = getSession()

const message = ref("")
const removedTopic = ref<string>()
const action = ref<"resolve" | "remove" | "topic.remove" | "reopen" | "reviewing">()

function actionLabel(action: string) {
    const labels: Record<string, string> = {
        "report.approved": "Closed",
        "report.removed": "Removed",
        "report.reopened": "Reopened",
        "report.topic.removed": "Topic Removed",
        "report.appeal.submitted": "Appealed",
        "report.appeal.accepted": "Accepted",
        "report.appeal.rejected": "Denied",
    }
    return labels[action] ?? action
}

function viewSubject() {
    const { id, context } = props.report.subject
    const path = context == null ? getRecordContextPath(id) : getCommentDiscussionPath(context, id)
    if (!path) {
        hints.addError("Unable to open the reported content.")
        return
    }

    return navigateTo(path)
}

const canModerate = computed(() => {
    return props.report.owner.id !== session.user.id
        && (session.moderatesAny(props.report.topics) || hasRole(session.user, "admin"))
})

const canClose = computed(() => {
    return canModerate.value
        && props.report.status === "pending"
})

const submitting = ref<boolean>(false)
async function handleAction(decision: typeof action.value | "appeal.accept" | "appeal.reject" = action.value) {
    if (!decision || decision === "reviewing" || submitting.value) return

    try {
        submitting.value = true
        const reportId = extractId(props.report.id)
        const path = decision === "topic.remove" ? "remove-topic" : decision.replace(".", "/")
        let endpoint = `/api/report/${reportId}/${path}`
        if (decision === "topic.remove" || !hasRole(session.user, "admin")) {
            const topic = decision === "topic.remove" ? removedTopic.value : props.report.topics.find(topic => session.moderates(topic))
            const topicId = extractId(topic)
            if (!topicId) throw new Error("No assigned topic for this report action.")
            endpoint = `/api/topic/${topicId}/reports/${reportId}/${path}`
        }
        await useApi(endpoint, {
            body: {
                message: message.value
            }
        })
        hints.addSuccess(`Report ${decision} successfully.`)
        cancelAction()
        emit("refresh")
    }
    catch (error: any) {
        console.log(error)
        hints.addError(`Failed to ${decision} report.`, error)
    }
    finally {
        submitting.value = false
    }
}

const canRemove = computed(() => {
    return props.report.owner.id !== session.user.id
        && hasRole(session.user, "admin")
        && props.report.status === "pending"
})

function canRemoveTopic(topic: string) {
    return canModerate.value
        && hasRole(session.user, "moderator")
        && session.moderates(topic)
        && !props.report.subject.id.startsWith("topic:")
        && !props.report.subject.id.startsWith("comment:")
        && props.report.status === "pending"
}

const canReopen = computed(() => {
    return canModerate.value
        && ["closed", "removed", "denied"].includes(props.report.status)
})

const canReview = computed(() => {
    return canModerate.value
        && props.report.status === "appealed"
        && props.report.moderator?.id !== session.user.id
})

function selectAction(nextAction: NonNullable<typeof action.value>, topic?: string) {
    if (action.value === nextAction && removedTopic.value === topic) return
    message.value = ""
    action.value = nextAction
    removedTopic.value = topic
}

function cancelAction() {
    message.value = ""
    action.value = undefined
    removedTopic.value = undefined
}

// ["pending", "removed", "appealed", "denied", "closed"]

const showComplaints = ref(["pending"].includes(props.report.status))
function toggleComplaints() {
    showComplaints.value = !showComplaints.value
}

const showHistory = ref<boolean>(["pending", "appealed"].includes(props.report.status))
function toggleHistory() {
    showHistory.value = !showHistory.value
}
</script>

<template>
    <article class="report box column g-2 p-3">
        <header class="column g-1">
            <div v-if="report.topics.length" class="row wrap g-1">
                <template v-for="topic in report.topics" :key="topic">
                    <TopicTag class="f-1 b-0" :topic="topic" />
                </template>
            </div>
            <div class="row wrap g-1">
                <Tag class="danger f-1 b-0 capitalize" :label="report.status" />
                <Tag class="danger f-2 b-0 capitalize" :label="report.subject.id.split(':')[0]" @click="viewSubject" />
                <Tag v-if="report.priority" class="danger f-1 b-0" icon="fa-star" label="Priority" />
                <Tag class="danger f-1 b-0" icon="fa-flag" :label="`${report.complaints.length} complaints`" />
                <Tag v-if="report.complaints.length > 0" class="danger b-0" @click="toggleHistory">
                    <i v-if="showHistory" class="fa-solid fa-angles-up"></i>
                    <i v-else class="fa-solid fa-angles-down"></i>
                </Tag>
            </div>
        </header>
        <CollapseTransition>
            <ul v-if="showComplaints" class="column g-2">
                <li v-for="(complaint, index) in report.complaints" :key="index" class="column g-1">
                    <div class="row g-1">
                        <Tag class="link f-1" label="Reported" />
                        <DurationTag width="6rem" :time="complaint.time" />
                    </div>
                    <blockquote>
                        <strong>{{ complaint.user.name }}:</strong>
                        {{ complaint.reason }}
                    </blockquote>
                </li>
            </ul>
        </CollapseTransition>
        <CollapseTransition>
            <ol v-if="report.history.length && showHistory" class="f-1 column g-2">
                <li v-for="entry in report.history" :key="`${entry.action}:${entry.time}`" class="column g-1">
                    <div class="row g-1">
                        <Tag class="link f-1" :label="actionLabel(entry.action)" />
                        <DurationTag width="6rem" :time="entry.time" />
                    </div>
                    <blockquote>
                        <p><strong>{{ entry.user.name }}:</strong> {{ entry.message }}</p>
                    </blockquote>
                </li>
            </ol>
        </CollapseTransition>
        <template v-if="canModerate">
            <CollapseTransition mode="out-in" :speed="200">
                <section v-if="action && action !== 'reviewing'" class="field g-2">
                    <textarea v-model="message" rows="3" :disabled="submitting" />
                    <div class="row g-2">
                        <button type="button" class="small f-1" :disabled="submitting" @click="handleAction()">
                            <span>Submit</span>
                        </button>
                        <button type="button" class="small f-1" :disabled="submitting" @click="cancelAction">
                            <span>Cancel</span>
                        </button>
                    </div>
                </section>
                <section v-else-if="action === 'reviewing'" class="column g-1">
                    <label class="field">
                        <textarea v-model="message" rows="3" :disabled="submitting" />
                    </label>
                    <div class="row g-1">
                        <button type="button" class="small f-1" :disabled="submitting" @click="handleAction('appeal.accept')">
                            <i class="fa-solid fa-check"></i>
                            <span>Accept</span>
                        </button>
                        <button type="button" class="small f-1" :disabled="submitting" @click="handleAction('appeal.reject')">
                            <i class="fa-solid fa-xmark"></i>
                            <span>Reject</span>
                        </button>
                        <button type="button" class="small f-1" :disabled="submitting" @click="cancelAction">
                            <i class="fa fa-ban"></i>
                            <span>Cancel</span>
                        </button>
                    </div>
                </section>
            </CollapseTransition>
            <section v-if="!action" class="row wrap g-1">
                <button v-if="canReopen" type="button" class="small f-1" :disabled="submitting" @click="selectAction('reopen')">
                    <i class="fa fa-undo"></i>
                    <span>Reopen</span>
                </button>
                <button v-if="canReview" type="button" class="small f-1" :disabled="submitting" @click="selectAction('reviewing')">
                    <i class="fa fa-archive"></i>
                    <span>Review</span>
                </button>
                <button v-if="canClose" type="button" class="small f-1" :disabled="submitting" @click="selectAction('resolve')">
                    <i class="fa fa-archive"></i>
                    <span>Close</span>
                </button>
                <button v-if="canRemove" type="button" class="small f-1" :disabled="submitting" @click="selectAction('remove')">
                    <i class="fa fa-trash-can"></i>
                    <span>Remove</span>
                </button>
                <template v-for="topic in report.topics" :key="topic">
                    <button v-if="canRemoveTopic(topic)" type="button" class="small" :disabled="submitting" @click="selectAction('topic.remove', topic)" :title="`Remove from ${topic.split(':')[1]}`">
                        <i class="fa fa-ban"></i>
                        <span>{{ extractId(topic) }}</span>
                    </button>
                </template>
            </section>
        </template>
    </article>
</template>

<style scoped lang="scss">
.timestamp {
    font-size: 0.8em;
    text-align: center;
    font-weight: var(--fw-normal);
}
</style>