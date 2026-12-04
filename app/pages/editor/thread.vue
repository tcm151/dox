<script setup lang="ts">
import EditorFrame from "./components/EditorFrame.vue"
import UploadedImages from "./components/UploadedImages.vue"
import type { Thread } from '@@/shared/types'
import type { CreateThreadRequest } from '@@/shared/types/requests'

const hints = useHints()
const settings = useSettings()

let newThread = ref<Pick<Thread, "content" | "tags">>({
    content: '',
    tags: [],
})

const topics = useTopicManager()

const contentFocused = ref(false)
function validContent() {
    const length = newThread.value.content.trim().length
    return length >= 4 && length <= 512
}

const images = useImageUploader('editorImages')
const imageLimit = computed(() => settings.app.media.images.attachments.threadLimit)

function selectImages() {
    if (images.uploaded.length >= imageLimit.value) {
        hints.addWarning(`Threads can have at most ${imageLimit.value} images.`)
        return
    }
    images.select()
}

async function uploadImages() {
    if (images.files && images.uploaded.length + images.files.length > imageLimit.value) {
        hints.addWarning(`Threads can have at most ${imageLimit.value} images.`)
        return
    }
    await images.upload()
}

const submitting = ref<boolean>(false)
async function submit() {
    if (!validContent()) {
        hints.addWarning("Thread content must be 4-512 characters.")
        return
    }
    if (topics.items.length == 0) {
        hints.addWarning("You must include at least one topic.")
        return
    }
    if (!settings.app.media.images.attachments.threads && images.uploaded.length > 0) {
        hints.addWarning("Image attachments to threads are disabled.")
        return
    }
    if (images.uploaded.length > imageLimit.value) {
        // TODO we need to handle this before they try and submit
        // since you can't remove an image once you have selected some
        hints.addWarning(`Threads can have at most ${imageLimit.value} images.`)
        return
    }

    try {
        submitting.value = true
        const threadId = await useApi<Thread["id"]>("/api/thread/add", {
            body: {
                content: newThread.value.content,
                tags: newThread.value.tags,
                topics: topics.items,
                images: images.uploaded.map(i => i.id),
            } satisfies CreateThreadRequest
        })

        images.uploaded = []
        return navigateTo(`/thread/${extractId(threadId)}`)
    }
    catch (error: any) {
        hints.addError("Failed to submit thread.", error)
    }
    finally {
        submitting.value = false
    }
}

</script>

<template>
    <EditorFrame title="New Thread" :submitting="submitting" @submit="submit">
        <template #header-actions>
            <ContentTagSelector v-model="newThread.tags" />
        </template>
        <template #form>
            <UploadedImages size="small" :images="images" />
            <MarkdownEditor bounded label="Content" :rows="12" v-model="newThread.content" @focus="contentFocused = true" @blur="contentFocused = false" />
            <TopicField :topics="topics" />
        </template>
        <template #preview>
            <Markdown class="content" :content="newThread.content" />
            <ThreadImages class="mt-3" :images="images.uploaded" />
        </template>
        <template #footer-actions>
            <button v-if="settings.app.media.images.attachments.threads" class="link" aria-label="Upload" @click="selectImages">
                <i class="fa-solid fa-images" aria-hidden="true"></i>
                <span>Upload</span>
            </button>
        </template>
        <OverlayTransition>
            <MediaUploader v-if="images.files" :media="images.files" :loading="images.uploading" @upload="uploadImages" @close="images.cancel" />
        </OverlayTransition>
    </EditorFrame>
</template>
