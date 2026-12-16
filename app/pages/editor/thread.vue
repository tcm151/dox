<script setup lang="ts">
import EditorFrame from "./components/EditorFrame.vue"
import UploadedImages from "./components/UploadedImages.vue"
import type { Thread } from '@@/shared/types'
import type { CreateThreadRequest } from '@@/shared/types/requests'

const hints = useHints()
const route = useRoute()
const settings = useSettings()
const slowMode = useSlowMode()

let newThread = ref<Pick<Thread, "content" | "tags">>({
    content: '',
    tags: [],
})

const quoteTarget = computedAsync<Thread | undefined>(async () => {
    const targetId = route.query.quoteTo
    if (typeof targetId !== "string" || !targetId) return

    return await useApi<Thread>(`/api/thread/${targetId}`)
})
const isQuote = computed(() => Boolean(quoteTarget.value || route.query.quoteTo))
const quoteState = slowMode.submissionState(() => quoteTarget.value, { quote: true })

const topics = useTopicManager()

const contentFocused = ref(false)
function validContent() {
    const length = newThread.value.content.trim().length
    return length >= 4 && length <= 512
}

const images = useImageUploader('editorImages')
const imageLimit = computed(() => settings.app.media.images.attachments.threadLimit)
const remainingImageCapacity = computed(() => Math.max(0, imageLimit.value - images.uploaded.length))

function selectImages() {
    if (images.uploaded.length >= imageLimit.value) {
        hints.addWarning(`Threads can have at most ${imageLimit.value} images.`)
        return
    }
    images.select()
}

async function uploadImage(file: File) {
    if (images.files && images.uploaded.length + images.files.length > imageLimit.value) {
        hints.addWarning(`Threads can have at most ${imageLimit.value} images.`)
        return
    }
    await images.upload(file)
}

const submitting = ref<boolean>(false)
async function submit() {
    if (isQuote.value && !quoteTarget.value) {
        hints.addWarning("Unable to load the thread to quote.")
        return
    }
    if (quoteTarget.value && quoteState.value.disabled) {
        hints.addWarning("This thread cannot be quoted.")
        return
    }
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
    if (!isQuote.value && images.uploaded.length > imageLimit.value) {
        hints.addWarning(`Threads can have at most ${imageLimit.value} images.`)
        return
    }

    try {
        submitting.value = true
        const endpoint = quoteTarget.value
            ? `/api/thread/${extractId(quoteTarget.value.id)}/quote`
            : "/api/thread/add"
        const threadId = await useApi<Thread["id"]>(endpoint, {
            body: {
                content: newThread.value.content,
                tags: newThread.value.tags,
                topics: topics.items,
                images: isQuote.value ? [] : images.uploaded.map(i => i.id),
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
    <EditorFrame :title="isQuote ? 'Quote Thread' : 'New Thread'" :submitting="submitting" @submit="submit">
        <template #header-actions>
            <ContentTagSelector v-model="newThread.tags" />
        </template>
        <template #form>
            <aside v-if="quoteTarget" class="quote-target br-medium border-subtle column g-2 p-3">
                <ContentMetadata :content="quoteTarget" />
                <ContentVisibility :tags="quoteTarget.tags" direct>
                    <Markdown compact class="content preview" :content="quoteTarget.content" />
                </ContentVisibility>
            </aside>
            <UploadedImages v-if="!isQuote" size="small" :images="images" />
            <MarkdownEditor bounded label="Content" :rows="12" v-model="newThread.content" @focus="contentFocused = true" @blur="contentFocused = false" />
            <TopicField :topics="topics" />
        </template>
        <template #preview>
            <aside v-if="quoteTarget" class="br-medium border-subtle column g-2 mb-3 p-3">
                <ContentMetadata :content="quoteTarget" />
                <ContentVisibility :tags="quoteTarget.tags" direct>
                    <Markdown compact class="content preview" :content="quoteTarget.content" />
                </ContentVisibility>
            </aside>
            <Markdown class="content" :content="newThread.content" />
            <ThreadImages v-if="!isQuote" class="mt-3" :images="images.uploaded" />
        </template>
        <template #footer-actions>
            <button v-if="settings.app.media.images.attachments.threads && !isQuote" class="link" aria-label="Upload" @click="selectImages">
                <i class="fa-solid fa-images" aria-hidden="true"></i>
                <span>Upload</span>
            </button>
        </template>
        <OverlayTransition>
            <MediaUploader v-if="images.files && !isQuote" :media="images.files" :loading="images.uploading" allow-removal :remaining-capacity="remainingImageCapacity" @upload="uploadImage" @remove="images.removePendingFile" @close="images.cancel" />
        </OverlayTransition>
    </EditorFrame>
</template>
