<script setup lang="ts">
import type { Comment, Gallery, Link, Post, Recording } from '@@/shared/types'

const hints = useHints()
const session = getSession()
const slowMode = useSlowMode()

const props = defineProps<{
    comment: Comment
    discussion: Post | Link | Gallery | Recording
    editing: boolean
    collapsed: boolean
}>()
const editedContent = ref("")

const emit = defineEmits<{
    (event: 'refresh'): void
    (event: 'options', comment: Comment): void
    (event: 'finish-edit'): void
}>()

watch(() => props.editing, (editing) => {
    if (editing) editedContent.value = props.comment.content
})

let replyText = ref("")
let replyTo = ref(false)
let submitting = ref(false)

function replyToComment() {
    const state = replyState.value
    if (state.disabled) {
        if (state.warning) hints.addWarning(state.warning)
        return
    }
    replyTo.value = true
}

function cancelComment() {
    replyTo.value = false
    replyText.value = ""
}

const replyState = slowMode.submissionState(
    () => props.discussion,
    {
        additionalLocks: () => [props.comment],
    },
)

async function updateComment() {
    try {
        await useApi(`/api/comment/${extractId(props.comment.id)}/edit`, {
            body: {
                content: editedContent.value,
            }
        })
        emit("finish-edit")
        emit("refresh")
    }
    catch (error: unknown) {
        hints.addHttpError(error, "Failed to update comment.")
    }
}

async function submitComment(replyId: { id: string }, content: string) {
    if (submitting.value) return
    if (!session.isAuthenticated) {
        hints.addWarning("You must be logged in to interact with others.")
        return
    }
    const state = replyState.value
    if (state.disabled) {
        if (state.warning) hints.addWarning(state.warning)
        return
    }
    submitting.value = true
    try {
        await useApi("/api/comment/add", {
            body: {
                time: new Date(),
                user: session.user.id,
                context: props.comment.context,
                replyTo: replyId.id,
                content: content,
                votes: {
                    positive: [session.user.id],
                    misleading: [],
                    negative: [],
                },
            }
        })
        slowMode.recordSubmission(props.discussion.id)
        replyTo.value = false
        replyText.value = ""
        emit("refresh")
    }
    catch (error: unknown) {
        hints.addHttpError(error, "Failed to reply to comment.", [409, 429])
    }
    finally {
        submitting.value = false
    }
}

</script>


<template>
    <ContentVisibility v-if="comment" :tags="comment.tags">
        <article class="comment" :id="comment.id">
            <ContentMetadata compact :content="comment">
                <template #actions>
                    <button v-if="comment.status === 'active'" type="button" class="tag secondary" :disabled="replyState.disabled" @click="replyToComment">
                        <i class="fa-solid fa-reply" aria-hidden="true"></i>
                        <span>Reply</span>
                    </button>
                    <Authenticated>
                        <template v-if="comment.status === 'active'">
                            <button type="button" class="tag secondary" title="Options" aria-label="Options" @click="emit('options', comment)">
                                <i aria-hidden="true" class="fa-solid fa-ellipsis"></i>
                            </button>
                        </template>
                    </Authenticated>
                </template>
            </ContentMetadata>
            <CollapseTransition>
                <div v-show="!collapsed" class="comment-panel">
                    <div class="comment-body">
                        <template v-if="!editing && comment.status !== 'quarantined'">
                            <Markdown class="p-3" :content="comment.content" />
                        </template>
                        <p v-else-if="comment.status === 'quarantined'" class="p-3">
                            [This comment was removed by moderators.]
                        </p>
                        <CollapseTransition>
                            <ReplyComposer
                                v-if="replyTo"
                                class="comment-reply px-3 pb-3"
                                autofocus
                                :submitting="submitting"
                                :disabled="replyState.disabled"
                                :warning="replyState.warning"
                                @submit="submitComment(comment, replyText)"
                                @cancel="cancelComment"
                                v-model="replyText"
                            />
                        </CollapseTransition>
                        <div class="comment-edit column g-2 px-3 pb-3 mt-2" v-if="editing">
                            <MarkdownEditor :rows="5" v-model="editedContent" />
                            <div class="row g-1">
                                <Tag type="success" icon="fa-save" label="Save" @click="updateComment" />
                                <Tag type="danger" icon="fa-cancel" label="Cancel" @click="emit('finish-edit')" />
                            </div>
                        </div>
                    </div>
                    <slot name="children" />
                </div>
            </CollapseTransition>
        </article>
    </ContentVisibility>
</template>

<style lang="scss">
article.comment {
    .reply-action {
        padding: 0.25rem 0.5rem;
        border-radius: 0.25rem;
    }

    .comment-reply, .comment-edit {
        textarea {
            max-height: 256px;
        }
    }
}
</style>