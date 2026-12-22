<script setup lang="ts">
import type { PostPreview } from "@@/shared/types/previews"

const props = defineProps<{
    post: PostPreview
    compact?: boolean
}>()

const session = getSession()

const authorUrl = computed(() => {
    if (props.post.user.id !== "user:deleted") return `/user/${extractId(props.post.user.id)}`
})

const membershipRequired = computed(() => {
    const access = props.post.access
    return access !== undefined && props.post.user.id !== session.user.id && !session.hasTier(access.tier.level)
})

const preview = usePostPreviewImage(() => props.post, () => membershipRequired.value)
const contentPreview = computed(() => {
    if (membershipRequired.value) return renderMarkdownText(props.post.access?.publicExcerpt ?? "")
    return renderMarkdownText(props.post.content ?? "")
})
</script>

<template>
    <PreviewShell class="post publication-card column" :class="{ compact }" :to="`/post/${extractId(post.id)}`" :link-label="`Open post: ${post.title}`">
        <div class="main box column f-1 g-2 p-4 text break">
            <h2 class="title">{{ post.title }}</h2>
            <ContentVisibility v-if="preview.image || contentPreview" :tags="post.tags">
                <img v-if="preview.image" :key="preview.image.url" :ref="preview.setElement" class="story-image br-medium" :src="preview.image.url" :alt="preview.image.description ?? post.title" loading="lazy" decoding="async" @error="preview.onError">
                <p v-if="contentPreview" class="description">{{ contentPreview }}</p>
            </ContentVisibility>
            <footer class="metadata row wrap g-1 mt-auto">
                <Tag class="byline secondary f-1" :to="authorUrl" icon="fa-user" :label="post.user.name" :aria-label="post.user.name" :title="post.user.name" />
                <Tag class="secondary" icon="fa-stopwatch">
                    <time :datetime="post.time">{{ formatAs("date-medium", post.time) }}</time>
                </Tag>
                <Tag v-if="membershipRequired" class="secondary inverted" title="Membership required">
                    <i class="fa-solid fa-credit-card" role="img" aria-label="Membership required"></i>
                </Tag>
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

    .byline {
        flex-basis: 5rem;
        min-width: 0;

        :deep(span) {
            overflow: hidden;
            text-overflow: ellipsis;
        }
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
        @container publication (min-width: #{$bp-tablet}) {
            .main {
                padding: 2rem !important;
                gap: 1rem !important;
            }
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

            .description {
                grid-area: content;
            }

            .metadata {
                grid-area: metadata;
            }
        }
    }
}
</style>
