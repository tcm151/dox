<script setup lang="ts">
import EditorFrame from "./components/EditorFrame.vue"
import type { Link } from "@@/shared/types"
import { rules } from "@@/shared/utils/Validator"

const hints = useHints()
const valid = useValidation()

const draft = useDrafts("link")
const title = toRef(draft, "title")
const description = toRef(draft, "description")
const url = toRef(draft, "url")
const tags = toRef(draft, "tags")
const preview = ref<Link["preview"]>({})
const previewLoading = ref(false)
const titleFocused = ref(false)
const urlFocused = ref(false)
let previewRequest = 0
let autoFilledTitle = ""
let autoFilledDescription = ""

const topics = draft.topics
await draft.load()

const displayTitle = computed(() => title.value || preview.value.title || "")
const displayDescription = computed(() => description.value.trim() || preview.value.description || "")
const domain = computed(() => {
    try {
        return new URL(url.value).hostname.replace(/^www\./i, "")
    }
    catch {
        return url.value
    }
})
const imageUrl = computed(() => {
    const source = preview.value.imageUrl
    if (!source) return

    try {
        const image = new URL(source)
        if (image.protocol !== "https:" || image.username || image.password || image.port) return
        return image.href
    }
    catch {
        return
    }
})

function validTitle() {
    return valid.check(rules.link.title, title.value)
}

function validUrl() {
    return valid.check(rules.link.url, url.value)
}

watch(url, (_newUrl, _oldUrl, onCleanup) => {
    const requestId = ++previewRequest
    preview.value = {}
    previewLoading.value = false
    if (autoFilledTitle && title.value === autoFilledTitle) title.value = ""
    autoFilledTitle = ""
    if (autoFilledDescription && description.value === autoFilledDescription) description.value = ""
    autoFilledDescription = ""
    const timer = setTimeout(() => {
        if (requestId === previewRequest && validUrl()) void loadPreview()
    }, 350)
    onCleanup(() => clearTimeout(timer))
})

async function loadPreview() {
    if (!validUrl()) return

    const requestId = ++previewRequest
    const previewUrl = url.value
    previewLoading.value = true
    try {
        const result = await useApi<Link["preview"]>("/api/link/preview", {
            body: { url: previewUrl },
        })
        if (requestId === previewRequest && url.value === previewUrl) {
            preview.value = result
            if (!title.value.trim() && result.title) {
                title.value = result.title
                autoFilledTitle = result.title
            }
            if (!description.value.trim() && result.description) {
                description.value = result.description
                autoFilledDescription = result.description
            }
        }
    }
    catch {
        if (requestId === previewRequest) preview.value = {}
    }
    finally {
        if (requestId === previewRequest) previewLoading.value = false
    }
}

const submitting = ref<boolean>(false)
async function submit() {
    const validation = useValidation()
        .match(title.value, rules.link.title, "Title")
        .match(url.value, rules.link.url, "URL")
        .match(description.value, rules.link.description, "Description")

    if (!validation.report()) return

    if (topics.items.length == 0) {
        hints.addWarning("You must include at least one topic.")
        return
    }

    try {
        submitting.value = true
        const linkId = await useApi<Link["id"]>("/api/link/add", {
            body: {
                title: title.value,
                description: description.value,
                url: url.value,
                tags: tags.value,
                topics: topics.items,
            },
        })
        await draft.complete()
        await navigateTo(`/link/${extractId(linkId)}`)
    }
    catch (error: any) {
        hints.addError("Failed to submit link.", error)
    }
    finally {
        submitting.value = false
    }
}
</script>

<template>
    <EditorFrame title="New Link" :submitting="submitting" @submit="submit">
        <template #header-actions>
            <ContentTagSelector v-model="tags" />
        </template>
        <template #form>
            <div class="field" :class="{ 'invalid': urlFocused && !validUrl() }">
                <label for="link-url">Link</label>
                <input id="link-url" type="url" v-model="url" @focus="urlFocused = true" @blur="urlFocused = false" />
            </div>
            <div class="field" :class="{ 'invalid': titleFocused && !validTitle() }">
                <label for="link-title">Title</label>
                <input id="link-title" v-model="title" @focus="titleFocused = true" @blur="titleFocused = false" />
            </div>
            <MarkdownEditor bounded class="f-1" label="Description" :rows="3" :max-length="rules.link.description.maxLength" v-model="description" />
            <TopicField :topics="topics" />
        </template>
        <template #preview>
            <div class="box background br-medium">
                <section class="link-detail box br-medium" :aria-busy="previewLoading">
                    <h1 class="mt-2">{{ displayTitle }}</h1>
                    <p class="description mt-3">
                        <span v-if="displayDescription" class="mr-3">{{ displayDescription }} </span>
                        <a v-if="validUrl()" class="destination" :href="url" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">
                            <i class="fa-solid fa-arrow-up-right-from-square mr-1"></i>
                            {{ domain }}
                        </a>
                    </p>
                    <img
                        v-if="imageUrl"
                        class="link-image mt-3"
                        :src="imageUrl"
                        :alt="preview.title || displayTitle"
                        loading="lazy"
                        decoding="async"
                        referrerpolicy="no-referrer"
                    >
                    <p v-if="previewLoading" class="muted mt-2" role="status">Loading preview...</p>
                </section>
            </div>
        </template>
        <template #footer-actions>
            <ButtonSpinner v-if="draft.tracked" class="link f-1 b-0" aria-label="Update" :loading="draft.saving" @click="draft.save()">
                <i class="fa-solid fa-folder-open" aria-hidden="true"></i>
                <span>Update</span>
            </ButtonSpinner>
            <ButtonSpinner v-else class="link f-1 b-0" aria-label="Save" :loading="draft.saving" @click="draft.save()">
                <i class="fa-solid fa-folder-open" aria-hidden="true"></i>
                <span>Save</span>
            </ButtonSpinner>
        </template>
    </EditorFrame>
</template>

<style scoped lang="scss">
.link-detail {
    min-width: 0;

    .description {
        color: var(--dark-2);
        overflow-wrap: anywhere;
    }

    .destination {
        display: inline-block;
        color: var(--link);
        font-weight: var(--fw-bold);
        text-decoration: none;
        overflow-wrap: anywhere;

        i {
            font-size: 0.85rem;
        }
    }

    .link-image {
        max-width: 100%;
        max-height: 640px;
        object-fit: contain;
        box-sizing: border-box;
        border: 1px solid var(--light-1);
        border-radius: 0.25rem;
    }
}
</style>
