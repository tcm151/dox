<script setup lang="ts">
import EditorFrame from "./components/EditorFrame.vue"
import UploadedImages from "./components/UploadedImages.vue"
import { rules } from "@@/shared/utils/Validator"

const hints = useHints()
const settings = useSettings()
const valid = useValidation()

const draft = useDrafts("gallery")
const images = draft.images
const topics = draft.topics
const title = toRef(draft, "title")
const description = toRef(draft, "description")
const tags = toRef(draft, "tags")
await draft.load()

const imageSlides = computed(() => images.uploaded.map((image, index) => ({
    id: image.id,
    url: image.url,
    alt: `${title.value} image ${index + 1}`,
})))

const submitting = ref<boolean>(false)
async function submit() {
    if (!settings.app.media.images.enabled || !settings.app.media.gallery.enabled) {
        hints.addMessage("Gallery publishing is not enabled.")
        return
    }
    if (images.uploaded.length == 0) {
        hints.addWarning("You must upload at least one image.")
        return
    }
    if (topics.items.length == 0) {
        hints.addWarning("You must include at least one topic.")
        return
    }
    if (!valid.check(rules.gallery.title, title.value)) {
        hints.addWarning(`Gallery titles must be between ${rules.gallery.title.minLength} and ${rules.gallery.title.maxLength} characters.`)
        return
    }

    try {
        submitting.value = true
        await useApi("/api/gallery/publish", {
            body: {
                images: images.uploaded.map(image => image.id),
                title: title.value,
                description: description.value,
                tags: tags.value,
                topics: topics.items,
            },
        })

        await draft.complete()
        images.uploaded = []
        topics.clear()
        description.value = ""
        tags.value = []
        hints.addSuccess("Images published.")
        await navigateTo("/feed/gallery")
    }
    catch (error: any) {
        hints.addError("Failed to publish images.", error)
    }
    finally {
        submitting.value = false
    }
}
</script>

<template>
    <EditorFrame title="New Gallery" :submitting="submitting" @submit="submit">
        <template #header-actions>
            <ContentTagSelector v-model="tags" />
        </template>
        <template #form>
            <UploadedImages size="large" :images="images" />
            <div class="field">
                <label>Title</label>
                <input v-model="title" v-bind="rules.gallery.title.html" />
            </div>
            <div class="field f-1">
                <label>Description</label>
                <MarkdownEditor bounded class="f-1" :rows="1" :max-length="rules.gallery.description.maxLength" v-model="description" />
            </div>
            <TopicField :topics="topics" />
        </template>
        <template #preview>
            <div class="column g-3">
                <h2 class="title text left">{{ title }}</h2>
                <ImageSlideshow :images="imageSlides" label="Uploaded images" />
                <Markdown compact class="content" :content="description" />
            </div>
        </template>
        <template #footer-actions>
            <button class="link active" aria-label="Browse" @click="images.select">
                <i class="fa-solid fa-images" aria-hidden="true"></i>
                <span>Browse</span>
            </button>
            <ButtonSpinner v-if="draft.tracked" class="link f-1 b-0" aria-label="Update" :loading="draft.saving" @click="draft.save()">
                <i class="fa-solid fa-folder-open" aria-hidden="true"></i>
                <span>Update</span>
            </ButtonSpinner>
            <ButtonSpinner v-else class="link f-1 b-0" aria-label="Save" :loading="draft.saving" @click="draft.save()">
                <i class="fa-solid fa-folder-open" aria-hidden="true"></i>
                <span>Save</span>
            </ButtonSpinner>
        </template>
        <OverlayTransition>
            <MediaUploader v-if="images.files" :media="images.files" :loading="images.uploading" @upload="images.upload" @close="images.cancel" />
        </OverlayTransition>
    </EditorFrame>
</template>
