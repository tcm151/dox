<script setup lang="ts">
import EditorFrame from "./components/EditorFrame.vue"
import type { Audio, ContentTag, Recording } from "@@/shared/types"

const hints = useHints()
const session = getSession()

const title = ref<string>("")
const description = ref<string>("")
const tags = ref<ContentTag[]>([])
const uploadedAudio = useSessionStorage<Audio | null>("uploadedAudio", null)

const { files, open: openFileDialog, reset } = useFileDialog({
    accept: "audio/*"
})

let uploading = ref<boolean>(false)
async function beginUpload() {
    if (!files.value) {
        hints.addWarning("Please select an audio file.")
        return
    }
    uploading.value = true
    try {
        uploadedAudio.value = await uploadMedia(files.value, "audio") ?? null
    }
    finally {
        uploading.value = false
        reset()
    }
}

function selectAudio() {
    if (!hasTrait(session.user, "confirmed")) {
        hints.addWarning("You must confirm your account before uploading audio.")
        return
    }
    openFileDialog()
}

async function clearAudio() {
    if (!uploadedAudio.value) return

    try {
        await useApi(`/api/media/${extractId(uploadedAudio.value.id)}/delete`)
        hints.addSuccess(`You have been refunded ${uploadedAudio.value.tokens} tokens.`)
        uploadedAudio.value = null
    }
    catch (error: unknown) {
        hints.addError("Unable to remove the uploaded audio.", error)
    }
}

const topics = useTopicManager()

const submitting = ref<boolean>(false)
async function submit() {
    if (title.value.trim().length < 4 || title.value.length > 128) {
        hints.addWarning("Title must be between 4 and 128 characters.")
        return
    }
    if (description.value.length > 256) {
        hints.addWarning("Descriptions must be 256 characters or fewer.")
        return
    }
    if (!uploadedAudio.value) {
        hints.addWarning("You must upload an audio file.")
        return
    }
    if (topics.items.length == 0) {
        hints.addWarning("You must include at least one topic.")
        return
    }

    submitting.value = true
    try {
        const recordingId = await useApi<Recording["id"]>("/api/recording/publish", {
            body: {
                media: uploadedAudio.value.id,
                title: title.value.trim(),
                description: description.value,
                tags: tags.value,
                topics: topics.items,
            },
        })

        uploadedAudio.value = null
        topics.clear()
        title.value = ""
        description.value = ""
        tags.value = []
        hints.addSuccess("Recording published.")
        await navigateTo(`/recording/${extractId(recordingId)}`)
    }
    catch (error: unknown) {
        hints.addError("Failed to publish audio.", error)
    }
    finally {
        submitting.value = false
    }
}
</script>

<template>
    <EditorFrame title="New Recording" :submitting="submitting" @submit="submit">
        <template #header-actions>
            <ContentTagSelector v-model="tags" />
        </template>
        <template #form>
            <div class="field">
                <label>Title</label>
                <input type="text" maxlength="128" v-model="title">
            </div>
            <aside v-if="uploadedAudio" class="field uploaded-audio">
                <label>Audio</label>
                <div class="row inline g-2">
                    <audio class="f-1" controls :src="`${uploadedAudio.url}.mp3`" />
                    <button class="danger b-0" @click="clearAudio">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            </aside>
            <div class="field f-1">
                <label>Description</label>
                <MarkdownEditor bounded class="f-1" :rows="8" :max-length="256" v-model="description" />
            </div>
            <TopicField :topics="topics" />
        </template>
        <template #preview>
            <h1 class="mb-2">{{ title }}</h1>
            <audio v-if="uploadedAudio" class="preview-audio mb-3" controls :src="uploadedAudio.url" />
            <Markdown class="content" :content="description" />
        </template>
        <template #footer-actions>
            <button class="link active" @click="selectAudio">
                <i class="fa-solid fa-music"></i>
                <span>Upload</span>
            </button>
        </template>
        <OverlayTransition>
            <MediaUploader v-if="files" :media="files" :loading="uploading" @upload="beginUpload" @close="reset" />
        </OverlayTransition>
    </EditorFrame>
</template>

<style scoped lang="scss">
aside.uploaded-audio audio,
audio.preview-audio {
    width: 100%;
}

input[type=file] {
    display: none;
}
</style>