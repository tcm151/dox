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
    return renderMarkdownText(props.post.content ?? "")
})
</script>

<template>
    <PreviewShell class="post publication-card column" :class="{ compact }" :to="`/post/${extractId(post.id)}`" :link-label="`Open post: ${post.title}`">
        <div class="main box column f-1 g-2 p-4 text break">
            <component :is="heading ?? 'h2'" class="title">{{ post.title }}</component>
            <ContentVisibility v-if="storyImage || contentPreview" :tags="post.tags">
                <img v-if="storyImage" class="story-image br-medium" :src="storyImage.url" :alt="storyImage.description ?? post.title" loading="lazy" decoding="async">
                <p v-if="contentPreview" class="description">{{ contentPreview }}</p>
            </ContentVisibility>
            <footer class="metadata row g-1 mt-auto">
                <!-- <TopicTag v-for="topic in post.topics" :key="topic"  class="f-1" :topic="topic" /> -->
                <Tag class="secondary f-1" icon="fa-user" :label="post.user.name" />
                <Tag class="secondary" icon="fa-stopwatch" :label="formatAs('date-medium', post.time)" />
                <Tag v-if="membershipRequired" class="secondary inverted" icon="fa-credit-card" title="Membership Required" />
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

    .title {
        font-size: 1.5rem;
        line-height: 1.1;
        line-clamp: 2;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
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
        font-size: 1rem;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        overflow: hidden;
    }

    &.lead {
        .main {
            padding: 2rem !important;
            gap: 1rem !important;
        }
        .title {
            font-size: clamp(1.5rem, 2vw, 2.5rem);
        }

        .story-image {
            aspect-ratio: 3 / 2;
            max-height: 26rem;
        }

        .description {
            line-height: 1.25;
            font-size: 1.125rem;
            line-clamp: 4;
            -webkit-line-clamp: 4;
        }
    }

    &:not(.lead) {
        .title {
            font-size: 1.125rem;
        }
        .description {
            font-size: 0.75rem;
            line-clamp: 4;
            -webkit-line-clamp: 4;
        }
    }

    &.compact {
        .main {
            padding: 0.75rem !important;
        }

        .title {
            font-size: 1rem;
        }

        .description {
            font-size: 0.75rem;
            line-clamp: 2;
            -webkit-line-clamp: 2;
        }

        .main:has(> .story-image) {
            display: grid;
            grid-template-columns: minmax(0, 1fr) 4rem;
            grid-template-areas:
                "title image"
                "content image"
                "metadata metadata";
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
