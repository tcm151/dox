<script setup lang="ts">
import Drafts from "./components/Drafts.client.vue"
import EditorFrame from "./components/EditorFrame.vue"
import UploadedImages from "./components/UploadedImages.vue"
import type { Draft, Post, SubscriptionTier } from '@@/shared/types'
import type { CreateDraftRequest, CreatePostRequest, UpdateDraftRequest } from '@@/shared/types/requests'

const hints = useHints()
const valid = useValidation()
const settings = useSettings()

const publicationTiers = await useDatasource<SubscriptionTier[]>("/api/membership/tiers", {
    immediate: settings.app.publications.enabled,
})

const route = useRoute()
type EditorPost = Pick<Draft, "title" | "content" | "tags" | "replyTo"> & {
    id?: string
    requiredTier?: string
    publicExcerpt?: string
}

let draft = ref<EditorPost>({
    title: '',
    content: '',
    tags: [],
})

const requiredTier = computed({
    get: () => draft.value.requiredTier ?? "",
    set: (tier: string) => {
        draft.value.requiredTier = tier || undefined
        if (!tier) draft.value.publicExcerpt = undefined
    },
})

const replyTo = computedAsync<Post | undefined>(async () => {
    if (route.query['replyTo'] || draft.value.replyTo) {
        const post = await useApi<Post>(`/api/post/${route.query['replyTo'] ?? extractId(draft.value.replyTo ?? "")}`)
        draft.value.replyTo = post.id
        useRouter().replace({ query: {} })
        return post
    }
})

let titleFocused = ref(false)
function validTitle() {
    return valid.post.title(draft.value.title)
}

const images = useImageUploader('editorImages')
const topics = useTopicManager()

let showDrafts = ref(false)
function viewDraft(existingDraft: Draft) {
    draft.value = existingDraft
    topics.set(existingDraft.topics)
    showDrafts.value = false
}

const submitting = ref<boolean>(false)
async function submit() {
    if (!validTitle()) {
        hints.addWarning("Title is invalid.")
        return
    }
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
                title: draft.value.title,
                content: draft.value.content,
                tags: draft.value.tags,
                replyTo: draft.value.replyTo,
                topics: topics.items,
                images: images.uploaded.map(i => i.id),
                requiredTier: settings.app.publications.enabled ? draft.value.requiredTier : undefined,
                publicExcerpt: settings.app.publications.enabled ? draft.value.publicExcerpt : undefined,
            } satisfies CreatePostRequest
        })
        
        images.uploaded = []
        navigateTo(`/post/${extractId(postId)}`)
    }
    catch (error: any) {
        hints.addError("Failed to submit post.", error)
    }
    finally {
        submitting.value = false
    }
}

onKeyStroke(["s", "S"], async (event) => {
    if (event.metaKey || event.ctrlKey) {
        event.preventDefault()
        await saveDraft()
    }
})

const saving = ref<boolean>(false)
async function saveDraft() {
    if (!validTitle()) {
        hints.addWarning("Title is invalid.")
        return
    }
    try {
        saving.value = true
        if (draft.value.id) {
            await useApi<Draft>(`/api/profile/drafts/${extractId(draft.value.id)}/update`, {
                body: {
                    title: draft.value.title,
                    content: draft.value.content,
                    tags: draft.value.tags,
                    topics: topics.items,
                } satisfies UpdateDraftRequest
            })
            hints.addSuccess("Draft updated.")
        }
        else {
            const response = await useApi<Draft>("/api/profile/drafts/add", {
                body: {
                    title: draft.value.title,
                    content: draft.value.content,
                    tags: draft.value.tags,
                    replyTo: draft.value.replyTo,
                    topics: topics.items,
                    images: images.uploaded.map(i => i.id)
                } satisfies CreateDraftRequest
            })
            draft.value.id = response.id
            hints.addSuccess("Draft saved.")
        }
    }
    catch (error: any) {
        hints.addError("Failed to save/update draft.", error)
    }
    finally {
        saving.value = false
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
            <button aria-label="Drafts" @click="showDrafts = true">
                <i class="fa-solid fa-compass-drafting" aria-hidden="true"></i>
                <span>Drafts</span>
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
            <MarkdownEditor bounded class="f-1" label="Content" :rows="12" v-model="draft.content" />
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
            <ButtonSpinner v-if="draft.id" class="link f-1 b-0" aria-label="Update" :loading="saving" @click="saveDraft">
                <i class="fa-solid fa-folder-open" aria-hidden="true"></i>
                <span>Update</span>
            </ButtonSpinner>
            <ButtonSpinner v-else class="link f-1 b-0" aria-label="Save" :loading="saving" @click="saveDraft">
                <i class="fa-solid fa-folder-open" aria-hidden="true"></i>
                <span>Save</span>
            </ButtonSpinner>
        </template>
        <OverlayTransition>
            <Drafts v-if="showDrafts" @view="viewDraft" @close="showDrafts = false" />
        </OverlayTransition>
        <OverlayTransition>
            <MediaUploader v-if="images.files" :media="images.files" :loading="images.uploading" @upload="images.upload" @close="images.cancel" />
        </OverlayTransition>
    </EditorFrame>
</template>
