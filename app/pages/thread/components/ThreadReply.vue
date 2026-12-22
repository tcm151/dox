<script setup lang="ts">
import type { Thread } from '@@/shared/types'
import { useSlowMode } from '@@/app/utils/slow'
import { rules } from "@@/shared/utils/Validator"
import { watch } from 'vue'

const props = defineProps<{
    thread: Thread
    active?: boolean
}>()

const hints = useHints()
const session = getSession()
const slowMode = useSlowMode()

const replyState = slowMode.submissionState(() => props.thread)
const replyText = ref("")
const replyTags = ref<string[]>([])
const submitting = ref(false)

const emit = defineEmits<{
    (event: 'reply'): void
    (event: 'cancel'): void
    (event: 'updated'): void
    (event: 'submitting', value: boolean): void
}>()

watch(() => props.active, (active) => {
    if (!active) resetReply()
})

function resetReply() {
    replyText.value = ""
    replyTags.value = []
}

function toggleReply() {
    if (!session.isAuthenticated) {
        hints.addWarning("You must be logged in to interact with others.")
        return
    }
    if (replyState.value.disabled) {
        if (replyState.value.warning) hints.addWarning(replyState.value.warning)
        return
    }

    emit('reply')
}

function openThread(event: MouseEvent | KeyboardEvent, threadId: string) {
    event.stopPropagation()
    if (event.target instanceof Element && event.target.closest("a")) return
    return navigateTo(`/thread/${extractId(threadId)}`)
}

function cancelReply() {
    resetReply()
    emit('cancel')
}

async function submitReply() {
    if (submitting.value) return
    if (!session.isAuthenticated) {
        hints.addWarning("You must be logged in to interact with others.")
        return
    }
    if (replyState.value.disabled) {
        if (replyState.value.warning) hints.addWarning(replyState.value.warning)
        return
    }

    const validation = useValidation()
        .match(replyText.value, rules.thread.content, "Reply")

    if (!validation.report()) return

    submitting.value = true
    emit('submitting', true)
    try {
        await useApi<Thread["id"]>(`/api/thread/${extractId(props.thread.id)}/reply`, {
            body: { content: replyText.value, tags: replyTags.value },
        })
        slowMode.recordSubmission(props.thread.id)
        cancelReply()
        emit('updated')
    }
    catch (error: unknown) {
        hints.addHttpError(error, "Failed to reply to thread.", [409, 429])
    }
    finally {
        submitting.value = false
        emit('submitting', false)
    }
}
</script>
<template>
    <article class="thread-reply column g-2 br-small">
        <ContentMetadata compact :content="thread">
            <template #actions>
                <button v-if="thread.status == 'active'" type="button" class="tag secondary" :disabled="replyState.disabled" @click="toggleReply">
                    <i class="fa-solid fa-reply" aria-hidden="true"></i>
                    <span>Reply</span>
                </button>
            </template>
        </ContentMetadata>
        <ContentVisibility :tags="thread.tags" direct>
            <Markdown compact class="content preview clickable" role="link" tabindex="0" aria-label="Open thread reply" :content="thread.content" @click="openThread($event, thread.id)" @keydown.enter.self="openThread($event, thread.id)" />
            <ThreadImages :images="thread.images" />
        </ContentVisibility>
        <p v-if="!active && replyState.warning" class="warning mt-2" role="status">{{ replyState.warning }}</p>
        <ReplyComposer v-if="active"
            show-content-tags
            class="pb-3"
            rows="3"
            autofocus
            :submitting="submitting"
            submit-label="Reply"
            submit-icon="fa-reply"
            :disabled="replyState.disabled"
            :warning="replyState.warning"
            v-model:tags="replyTags"
            @submit="submitReply"
            @cancel="cancelReply"
            v-model="replyText"
        />
    </article>
</template>

<style scoped lang="scss">
.reply-action {
    padding: 0.25rem 0.5rem;
    border-radius: 0.25rem;
}

</style>