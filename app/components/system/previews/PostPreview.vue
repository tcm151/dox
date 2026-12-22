<script setup lang="ts">
import type { PostPreview } from '@@/shared/types/previews'

const props = defineProps<{
    post: PostPreview
    pinned?: boolean
}>()

const session = getSession()
const thumbnailSize = ref({ width: '96px', height: '72px' })

const membershipRequired = computed(() => {
    const access = props.post.access
    return access !== undefined && props.post.user.id !== session.user.id && !session.hasTier(access.tier.level)
})

const contentPreview = computed(() => {
    return renderMarkdownText(membershipRequired.value ? props.post.access?.publicExcerpt ?? "" : props.post.content ?? "")
})
const preview = usePostPreviewImage(() => props.post, () => membershipRequired.value)
const previewImageTags = computed(() => membershipRequired.value ? props.post.tags : [])

function updateThumbnailSize(event: Event) {
    const image = event.currentTarget as HTMLImageElement
    if (!image.naturalWidth || !image.naturalHeight) return

    const aspectRatio = Math.min(16 / 9, Math.max(9 / 16, image.naturalWidth / image.naturalHeight))
    const width = Math.min(128, 96 * aspectRatio)
    const height = width / aspectRatio
    thumbnailSize.value = { width: `${width}px`, height: `${height}px` }
}
</script>

<template>
    <PreviewShell class="post" :to="`/post/${extractId(post.id)}`" :link-label="`Open post: ${post.title}`" :pinned="pinned">
        <template v-if="post.replyTo && post.replyTo.id">
            <div class="reply-to secondary row inline g-2 py-1 px-4" @click.stop="navigateTo(`/post/${extractId(post.replyTo.id)}`)">
                <i class="fa-solid fa-reply-all fa-flip-horizontal"></i>
                <p class="text truncate bold">{{ post.replyTo.title }}</p>
            </div>
        </template>
        <div class="main box column g-2 p-3 text break">
            <ContentMetadata :content="post" :pinned="pinned">
                <template #between>
                    <Tag v-if="membershipRequired" class="secondary inverted" icon="fa-credit-card" label="Paid" title="Membership required" />
                </template>
            </ContentMetadata>
            <div class="content-row row inline start g-2">
                <div class="details f-1">
                    <h3 class="title">
                        {{ post.title }}
                    </h3>
                    <template v-if="membershipRequired">
                        <p v-if="contentPreview" class="description content-preview mt-1">{{ contentPreview }}</p>
                    </template>
                    <ContentVisibility v-else class="mt-1" :tags="post.tags">
                        <p class="description content-preview mt-1">{{ contentPreview }}</p>
                    </ContentVisibility>
                </div>
                <ContentVisibility v-if="preview.image" :tags="previewImageTags">
                    <img :key="preview.image.url" :ref="preview.setElement" class="thumbnail br-medium border-subtle" :src="preview.image.url" :alt="preview.image.description ?? post.title" loading="lazy" decoding="async" :style="thumbnailSize" @load="updateThumbnailSize" @error="preview.onError">
                </ContentVisibility>
            </div>
        </div>
    </PreviewShell>
</template>

<style scoped lang="scss">
.post:has(.reply-to)  {
    .main {
        border-top: none;
    }
}

.main {
    min-width: 0;
    overflow: hidden;
}

.content-row, .details {
    min-width: 0;
}

.content-preview {
    line-clamp: 3;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    overflow: hidden;
}

.description {
    color: var(--dark-2);
    font-size: 0.875rem;
}

.thumbnail {
    flex: 0 0 auto;
    object-fit: contain;
}

.reply-to + .main {
    border-top-left-radius: 0;
    border-top-right-radius: 0;
}

.reply-to {
    border-top-left-radius: inherit;
    border-top-right-radius: inherit;

    p {
        letter-spacing: 0.025rem;
    }
}
</style>