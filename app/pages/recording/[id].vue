<script setup lang="ts">
import type { Recording, SortType } from "@@/shared/types"
import { extractId } from "@@/shared/utils/records"
import { awardTransferTokens } from "@@/shared/utils/tokenEconomy"
import CommentSection from "../post/components/CommentSection.vue"
import { useSlowMode } from "@@/app/utils/slow"

const hints = useHints()
const route = useRoute()
const events = useEvents()
const session = getSession()
const preferences = useFeedPreferences()
const slowMode = useSlowMode()
const id = computed(() => route.params.id?.toString() ?? "")
const viewSort = useViewSort(preferences.commentSort)
const sortBy = viewSort.sort

const { data: recording, status, refresh } = await useDatasource<Recording>(`/api/recording/${id.value}`, {
    query: { sortBy },
})
const commentState = slowMode.submissionState(() => recording.value)
const showOptions = ref(false)
const showCommentBox = ref(false)
const playbackError = ref(false)
const audioPlayer = ref<HTMLAudioElement>()
const editingRecording = ref(false)
const savingRecording = ref(false)
const editedTitle = ref("")
const editedDescription = ref("")
const comment = ref("")
const submitting = ref(false)

watch(id, () => {
    playbackError.value = false
})

onMounted(() => {
    if (audioPlayer.value?.error) playbackError.value = true
})

function toggleCommentBox() {
    if (!showCommentBox.value && commentState.value.disabled) {
        if (commentState.value.warning) hints.addWarning(commentState.value.warning)
        return
    }
    showCommentBox.value = !showCommentBox.value
    if (!showCommentBox.value) comment.value = ""
}

async function submitComment() {
    const currentRecording = recording.value
    if (submitting.value || !currentRecording) return
    if (!session.isAuthenticated) {
        hints.addWarning("You must be logged in to interact with others.")
        return
    }
    if (commentState.value.disabled) {
        if (commentState.value.warning) hints.addWarning(commentState.value.warning)
        return
    }

    submitting.value = true
    try {
        await useApi("/api/comment/add", {
            body: {
                context: currentRecording.id,
                replyTo: currentRecording.id,
                content: comment.value,
            },
        })
        slowMode.recordSubmission(currentRecording.id)
        await refresh()
        comment.value = ""
        showCommentBox.value = false
    }
    catch (error: unknown) {
        hints.addHttpError(error, "Failed to add comment.", [409, 429])
    }
    finally {
        submitting.value = false
    }
}

async function refreshRecording(sortType: SortType) {
    if (sortType === sortBy.value) {
        await refresh()
        return
    }
    viewSort.setSort(sortType)
}

function startEditingRecording() {
    if (!recording.value) return
    editedTitle.value = recording.value.title
    editedDescription.value = recording.value.description
    editingRecording.value = true
}

async function saveRecording() {
    const currentRecording = recording.value
    if (!currentRecording || savingRecording.value) return

    savingRecording.value = true
    try {
        await useApi(`/api/recording/${extractId(currentRecording.id)}/edit`, {
            body: { title: editedTitle.value, description: editedDescription.value },
        })
        hints.addSuccess("Recording updated.")
        editingRecording.value = false
        await refresh()
    }
    catch (error: unknown) {
        hints.addHttpError(error, "Failed to update recording.")
    }
    finally {
        savingRecording.value = false
    }
}

async function awardRecording() {
    const currentRecording = recording.value
    if (!currentRecording) return
    if (currentRecording.user.id === session.user.id) {
        hints.addWarning("You can't award your own recordings.")
        return
    }
    if (currentRecording.votes.awards.includes(session.user.id)) {
        hints.addWarning("You have already awarded this recording.")
        return
    }
    if (session.user.tokens < awardTransferTokens) {
        hints.addWarning("You don't have enough tokens.")
        return
    }

    events.publish(Trigger.showPopup, {
        title: "Confirm Award",
        message: `Are you sure you want to award this recording? It will cost ${awardTransferTokens} tokens.`,
        accept: async () => {
            try {
                await useApi(`/api/recording/${extractId(currentRecording.id)}/award`)
                hints.addSuccess("Successfully awarded recording.")
                await refresh()
            }
            catch (error: unknown) {
                hints.addHttpError(error, "Failed to award recording.")
            }
        },
    })
}

function deleteRecording() {
    const currentRecording = recording.value
    if (!currentRecording) return

    events.publish(Trigger.showPopup, {
        title: "Confirm Deletion",
        message: "Are you sure you want to delete this recording and its audio upload?",
        accept: async () => {
            try {
                const result = await useApi<{ refundedTokens: number, preserved: boolean }>(`/api/recording/${extractId(currentRecording.id)}/delete`)
                hints.addSuccess(`Recording deleted. The audio owner was refunded ${result.refundedTokens} tokens.`)
                if (result.preserved) await refresh()
                else return navigateTo("/feed/recordings")
            }
            catch (error: unknown) {
                hints.addHttpError(error, "Failed to delete recording.")
            }
        },
    })
}

async function archiveRecording() {
    const currentRecording = recording.value
    if (!currentRecording) return

    const wasArchived = currentRecording.status === "archived"
    try {
        await useApi(`/api/recording/${extractId(currentRecording.id)}/archive`)
        hints.addSuccess(wasArchived ? "Recording unarchived." : "Recording archived.")
        await refresh()
    }
    catch (error: unknown) {
        hints.addHttpError(error, "Failed to update recording status.")
    }
}
</script>

<template v-if="id">
    <article v-if="recording" class="content-width column g-2 p-4">
        <section class="box br-medium column g-2 p-4">
            <ContentMetadata :content="recording" />
            <h1 v-if="!editingRecording" class="mt-2">{{ recording.title }}</h1>
            <input v-else v-model="editedTitle" class="field" type="text" minlength="4" maxlength="128" aria-label="Recording title">
            <p v-if="recording.status !== 'active' && !hasRole(session.user, 'admin')" class="warning" role="status">This recording is unavailable.</p>
            <ContentVisibility v-else :tags="recording.tags" direct>
                <Markdown v-if="!editingRecording && recording.description" compact class="content" :content="recording.description" />
                <audio v-if="recording.media" ref="audioPlayer" controls preload="metadata" name="media" :aria-label="`Audio player for ${recording.title}`" @error="playbackError = true" @loadedmetadata="playbackError = false">
                    <source type="audio/mpeg" :src="`${recording.media.url}.mp3`" @error="playbackError = true" />
                </audio>
                <p v-if="playbackError" class="warning" role="status">Audio could not be played. The file may be missing, corrupted, or unsupported by this browser. The recording and its discussion are still available.</p>
            </ContentVisibility>
            <MarkdownEditor v-if="editingRecording" :rows="5" :max-length="256" v-model="editedDescription" />
            <ClientOnly>
                <div v-if="!editingRecording" class="row g-1">
                    <button class="f-1" :disabled="commentState.disabled" @click="toggleCommentBox">
                        <i class="fa-solid fa-comment"></i>
                        <span>Comment</span>
                    </button>
                    <button v-if="session.isAuthenticated" class="options" title="Options" aria-label="Options" @click="showOptions = !showOptions">
                        <i class="fa-solid fa-ellipsis" aria-hidden="true"></i>
                    </button>
                    <OverlayTransition>
                        <ExtraOptions
                            v-if="showOptions"
                            :target="recording"
                            @updated="refresh"
                            @edit="startEditingRecording"
                            @award="awardRecording"
                            @report="submitReport(recording.id)"
                            @delete="deleteRecording"
                            @archive="archiveRecording"
                            @close="showOptions = false"
                        />
                    </OverlayTransition>
                </div>
            </ClientOnly>
            <p v-if="!showCommentBox && commentState.warning" class="warning" role="status">{{ commentState.warning }}</p>
            <CollapseTransition>
                <div v-if="showCommentBox" class="column g-2">
                    <MarkdownEditor :rows="5" v-model="comment" />
                    <p v-if="commentState.warning" class="warning" role="status">{{ commentState.warning }}</p>
                    <div class="row g-2">
                        <ButtonSpinner class="success f-1" :loading="submitting" :disabled="commentState.disabled" @click="submitComment">
                            <i class="fa-solid fa-comment"></i>
                            <span>Submit</span>
                        </ButtonSpinner>
                        <button class="danger" @click="toggleCommentBox">
                            <i class="fa-solid fa-ban"></i>
                            <span>Cancel</span>
                        </button>
                    </div>
                </div>
            </CollapseTransition>
            <div v-if="editingRecording" class="row g-1">
                <ButtonSpinner class="success f-1" :loading="savingRecording" @click="saveRecording">
                    <i class="fa-solid fa-floppy-disk"></i>
                    <span>Save</span>
                </ButtonSpinner>
                <button class="danger" @click="editingRecording = false">
                    <i class="fa-solid fa-ban"></i>
                    <span>Cancel</span>
                </button>
            </div>
        </section>
        <CommentSection :target="recording" :sort-type="sortBy" :loading="status" @refresh="refreshRecording" />
    </article>
    <article v-else class="content-width column p-4">
        <footer class="box text center p-4">
            There is nothing here.
        </footer>
    </article>
</template>

<style scoped lang="scss">
audio {
    width: 100%;
}
</style>