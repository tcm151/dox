<script setup lang="ts">
import type { PostPreview } from "@@/shared/types/previews"

const props = defineProps<{
    post: PostPreview
    compact?: boolean
}>()

const session = getSession()

const membershipRequired = computed(() => {
    const access = props.post.access
    return access !== undefined && props.post.user.id !== session.user.id && !session.hasTier(access.tier.level)
})

const storyImage = computed(() => membershipRequired.value ? undefined : props.post.images[0])
const contentPreview = computed(() => {
    if (membershipRequired.value) return renderMarkdownText(props.post.access?.publicExcerpt ?? "")
    return props.compact ? "" : renderMarkdownText(props.post.content ?? "")
})
</script>

<template>
    <PreviewShell class="post publication-card" :class="{ compact }" :to="`/post/${extractId(post.id)}`" :link-label="`Open post: ${post.title}`">
        <div class="main box column g-2 p-3 text break">
            <h2 class="title">{{ post.title }}</h2>
            <ContentVisibility v-if="storyImage || contentPreview" :tags="post.tags">
                <img v-if="storyImage" class="story-image br-medium" :src="storyImage.url" :alt="storyImage.description ?? post.title" loading="lazy" decoding="async">
                <p v-if="contentPreview" class="description">{{ contentPreview }}</p>
            </ContentVisibility>
            <ContentMetadata :content="post" :compact="compact" class="metadata">
                <template #between>
                    <Tag v-if="membershipRequired" class="secondary inverted" icon="fa-credit-card" label="Paid" title="Membership required" />
                </template>
            </ContentMetadata>
        </div>
    </PreviewShell>
</template>

<style scoped lang="scss">
.publication-card {
    .main {
        min-width: 0;
        overflow: hidden;
    }

    .title {
        font-size: 1.4rem;
        line-height: 1;
        line-clamp: 3;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 3;
        overflow: hidden;
    }

    .story-image {
        width: 100%;
        aspect-ratio: 16 / 9;
        object-fit: cover;
    }

    &:not(.compact) .story-image {
        order: -1;
    }

    .description {
        color: var(--dark-2);
        font-size: 0.875rem;
        line-clamp: 3;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 3;
        overflow: hidden;
    }

    &.lead {
        .title {
            font-size: clamp(1.5rem, 2vw, 2.5rem);
        }

        .story-image {
            aspect-ratio: 3 / 2;
            max-height: 26rem;
        }
    }

    &.compact {
        .title {
            font-size: 1.125rem;
        }

        .main:has(> .story-image) {
            display: grid;
            grid-template-columns: minmax(0, 1fr) 3rem;
            grid-template-areas: "title image" "metadata metadata";
            align-items: start;

            .title {
                grid-area: title;
            }

            .story-image {
                grid-area: image;
                aspect-ratio: 1;
            }

            .metadata {
                grid-area: metadata;
            }
        }
    }
}
</style>
