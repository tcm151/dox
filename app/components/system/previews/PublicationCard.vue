<script setup lang="ts">
import type { PostPreview } from "@@/shared/types/previews"

const props = defineProps<{
    post: PostPreview
    compact?: boolean
    heading?: "h2" | "h3"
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
    <PreviewShell class="post publication-card column" :class="{ compact }" :to="`/post/${extractId(post.id)}`" :link-label="`Open post: ${post.title}`">
        <div class="main box column f-1 g-2 p-3 text break">
            <component :is="heading ?? 'h2'" class="title">{{ post.title }}</component>
            <ContentVisibility v-if="storyImage || contentPreview" :tags="post.tags">
                <img v-if="storyImage" class="story-image br-medium" :src="storyImage.url" :alt="storyImage.description ?? post.title" loading="lazy" decoding="async">
                <p v-if="contentPreview" class="description">{{ contentPreview }}</p>
            </ContentVisibility>
            <footer class="metadata row inline g-2 mt-auto text small">
                <NuxtLink v-if="post.user.id !== 'user:deleted'" class="byline text truncate" :to="`/user/${extractId(post.user.id)}`" :title="post.user.name">{{ post.user.name }}</NuxtLink>
                <span v-else>deleted</span>
                <time :datetime="post.time">{{ formatAs("date-medium", post.time) }}</time>
                <Tag v-if="membershipRequired" class="secondary inverted" icon="fa-credit-card" label="Paid" title="Membership required" />
            </footer>
        </div>
    </PreviewShell>
</template>

<style scoped lang="scss">
.publication-card {
    min-width: 0;

    .main {
        overflow: hidden;
        overflow-wrap: anywhere;
    }

    .metadata {
        color: var(--dark-2);
        white-space: nowrap;

        .byline {
            min-width: 0;
        }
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
            grid-template-areas: "title image" "metadata image";
            grid-template-rows: auto 1fr;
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
