<script setup lang="ts">
import EditorFrame from "./components/EditorFrame.vue"
import UploadedImages from "./components/UploadedImages.vue"
import type { Post, SubscriptionTier } from '@@/shared/types'
import type { CreatePostRequest } from '@@/shared/types/requests'
import { rules } from "@@/shared/utils/Validator"

const hints = useHints()
const valid = useValidation()
const settings = useSettings()
const session = getSession()

const publicationTiers = await useDatasource<SubscriptionTier[]>("/api/membership/tiers", {
    immediate: settings.app.publications.enabled,
})

const route = useRoute()
const draft = useDrafts("post")
const images = draft.images
const topics = draft.topics
await draft.load()

const previewImages = computed(() => images.uploaded.filter(image => image.user.id === session.user.id))
const selectedPreviewImage = computed({
    get: () => draft.previewImage ?? "",
    set: (value: string) => {
        draft.previewImage = value || undefined
    },
})
const paidPost = computed(() => settings.app.publications.enabled && Boolean(draft.requiredTier))
const defaultPreviewImageLabel = computed(() => paidPost.value ? "No Preview Image" : "First Attachment (Default)")
const previewImageHelpId = computed(() => paidPost.value ? "post-preview-image-help" : undefined)

watch(previewImages, (options) => {
    if (!options.some(image => image.id === draft.previewImage)) draft.previewImage = undefined
}, { immediate: true })

const requiredTier = computed({
    get: () => draft.requiredTier ?? "",
    set: (tier: string) => {
        draft.requiredTier = tier || undefined
        if (!tier) draft.publicExcerpt = undefined
    },
})

const replyTo = computedAsync<Post | undefined>(async () => {
    if (route.query['replyTo'] || draft.replyTo) {
        const post = await useApi<Post>(`/api/post/${route.query['replyTo'] ?? extractId(draft.replyTo ?? "")}`)
        draft.replyTo = post.id
        const query = { ...route.query }
        delete query.replyTo
        useRouter().replace({ query })
        return post
    }
})

let titleFocused = ref(false)
function validTitle() {
    return valid.check(rules.post.title, draft.title)
}

const submitting = ref<boolean>(false)
async function submit() {
    const validation = useValidation()
        .match(draft.title, rules.post.title, "Title")

    if (!validation.report()) return

    if (topics.items.length == 0) {
        hints.addWarning("You must include at least one topic.")
        return
    }
    if (!settings.app.media.images.attachments.posts && images.uploaded.length > 0) {
        hints.addWarning("Image attachments to posts and replies are disabled.")
        return
    }
    try {
        submitting.value = true
        const postId = await useApi<Post["id"]>("/api/post/add", {
            body: {
                title: draft.title,
                content: draft.content,
                tags: draft.tags,
                replyTo: draft.replyTo,
                topics: topics.items,
                images: images.uploaded.map(i => i.id),
                requiredTier: settings.app.publications.enabled ? draft.requiredTier : undefined,
                publicExcerpt: settings.app.publications.enabled ? draft.publicExcerpt : undefined,
                previewImage: draft.previewImage,
            } satisfies CreatePostRequest
        })
        
        images.uploaded = []
        await draft.complete()
        navigateTo(`/post/${extractId(postId)}`)
    }
    catch (error: any) {
        hints.addError("Failed to submit post.", error)
    }
    finally {
        submitting.value = false
    }
}

</script>

<template>
    <EditorFrame title="New Post" :submitting="submitting" @submit="submit">
        <template #header-actions>
            <ContentTagSelector v-model="draft.tags" />
            <button v-if="replyTo" class="reply-to secondary f-1">
                <i class="fa-solid fa-reply-all fa-flip-horizontal"></i>
                <p class="text bold truncate">{{ replyTo.title }}</p>
            </button>
        </template>
        <template #form>
            <div class="field" :class="{ 'invalid': titleFocused && !validTitle() }">
                <label for="post-title">Title</label>
                <input id="post-title" type="text" v-model="draft.title" @focus="titleFocused = true" @blur="titleFocused = false">
            </div>
            <template v-if="settings.app.publications.enabled">
                <label class="field g-1">
                    <span>Membership Access</span>
                    <select v-model="requiredTier" :disabled="publicationTiers.status.value === 'pending' || Boolean(publicationTiers.error.value)">
                        <option value="">Public</option>
                        <option v-for="tier in publicationTiers.data.value ?? []" :key="tier.id" :value="tier.id">
                            {{ tier.name }}
                        </option>
                    </select>
                </label>
                <MarkdownEditor v-if="draft.requiredTier" bounded label="Public Excerpt" :rows="5" v-model="draft.publicExcerpt" />
            </template>
            <UploadedImages size="small" :images="images" />
            <div v-if="previewImages.length" class="column g-1">
                <label class="field g-1">
                    <span>Preview Image</span>
                    <select v-model="selectedPreviewImage" :aria-describedby="previewImageHelpId">
                        <option value="">{{ defaultPreviewImageLabel }}</option>
                        <option v-for="(image, index) in previewImages" :key="image.id" :value="image.id">{{ image.name || image.description || `Image ${index + 1}` }}</option>
                    </select>
                </label>
                <small v-if="previewImageHelpId" :id="previewImageHelpId">Readers without a membership can view and download the selected image. Choose No Preview Image to show none.</small>
            </div>
            <MarkdownEditor bounded label="Content" :rows="12" v-model="draft.content" />
            <TopicField :topics="topics" />
        </template>
        <template #preview>
            <h1 class="mb-2">{{ draft.title }}</h1>
            <Markdown class="content" :content="draft.content" show-image-alt-text />
        </template>
        <template #footer-actions>
            <button v-if="settings.app.media.images.attachments.posts" class="link f-1 b-0" aria-label="Upload" @click="images.select">
                <i class="fa-solid fa-images" aria-hidden="true"></i>
                <span>Upload</span>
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

<style scoped lang="scss">
.reply-to {
    min-width: 0;
}
</style>
