<script setup lang="ts">
import type { FeedContentType, SavedFeedListItem, SortMode } from "@@/shared/types"

definePageMeta({ layout: "simple" })

const hints = useHints()
const events = useEvents()

const feeds = useDatasource<SavedFeedListItem[]>("/api/feed")

const deleting = ref<string>()

const contentTypeLabels: Record<FeedContentType, string> = {
    post: "Posts",
    link: "Links",
    thread: "Threads",
    gallery: "Galleries",
}
const contentTypeIcons: Record<FeedContentType, string> = {
    post: "fa-file",
    link: "fa-link",
    thread: "fa-comment",
    gallery: "fa-image",
}
const sortLabels: Record<SortMode, string> = {
    new: "New",
    hot: "Hot",
    top: "Top",
}

function editFeed(feed: SavedFeedListItem) {
    return navigateTo({ path: "/feeds/builder", query: { id: extractId(feed.id) } })
}

function deleteFeed(feed: SavedFeedListItem) {
    const id = extractId(feed.id)
    events.publish(Trigger.showPopup, {
        title: "Confirm Deletion",
        message: `Are you sure you want to delete "${feed.name}"?`,
        accept: async () => {
            deleting.value = id
            try {
                await useApi(`/api/feed/${id}/delete`)
                hints.addSuccess(`Deleted "${feed.name}".`)
            }
            catch (error: unknown) {
                hints.addHttpError(error, "Unable to delete saved feed.")
                return
            }
            finally {
                deleting.value = undefined
                await feeds.refresh()
            }
        },
    })
}
</script>

<template>
    <article class="content-width column g-2 p-4 f-1">
        <header class="row wrap inline between g-2">
            <h1>Your Feeds</h1>
            <button class="link" @click="navigateTo('/feeds/builder')">
                Create Feed
            </button>
        </header>
        <section class="column g-2">
            <p v-if="feeds.status.value === 'pending'" role="status">Loading your feeds...</p>
            <p v-else-if="feeds.status.value === 'error'" class="negative" role="alert">Unable to load your feeds.</p>
            <p v-else-if="!feeds.data.value?.length">You haven't saved any feeds yet.</p>
            <ul v-else class="column g-2 f-1 saved-feed-list">
                <li v-for="feed in feeds.data.value" :key="feed.id" class="saved-feed-preview box background animate hover-shadow">
                    <article class="main box column g-2 p-4">
                        <header class="row wrap inline between g-2">
                            <h2 class="title text break">{{ feed.name }}</h2>
                        </header>
                        <Markdown compact class="content preview description" :content="feed.description" />
                        <div class="row wrap g-1" role="group" :aria-label="`Filters for ${feed.name}`">
                            <template v-for="user in feed.users" :key="user.id">
                                <Tag class="info f-1" icon="fa-user" :label="user.name" title="User filter" />
                            </template>
                            <template v-for="topic in feed.topics" :key="topic">
                                <TopicTag class="f-1" :topic="topic" />
                            </template>
                            <template v-for="type in feed.types" :key="type">
                                <Tag class="meta" :icon="contentTypeIcons[type]" :label="contentTypeLabels[type]" />
                            </template>
                            <Tag class="meta" icon="fa-filter" :label="feed.mode === 'any' ? 'Any' : 'All'" title="Match mode" />
                            <Tag class="meta" icon="fa-sort" :label="sortLabels[feed.sort]" title="Default sort" />
                            <button class="tag dark" @click="editFeed(feed)">
                                <i class="fa fa-edit"></i>
                                <span>Edit</span>
                            </button>
                            <ButtonSpinner class="tag dark" :loading="deleting === extractId(feed.id)" :disabled="Boolean(deleting)" @click="deleteFeed(feed)">
                                <i class="fa fa-trash-can"></i>
                                <span>Delete</span>
                            </ButtonSpinner>
                        </div>
                    </article>
                </li>
            </ul>
        </section>
    </article>
</template>

<style scoped lang="scss">
.saved-feed-list {
    min-height: 0;
    overflow-y: auto;
}

.saved-feed-preview {
    min-width: 0;

    .main {
        min-width: 0;
        overflow: hidden;
    }

    .title {
        min-width: 0;
        color: $black-0;
        overflow-wrap: anywhere;
    }

    .description {
        color: $white-3;
        font-size: 0.875rem;
        line-clamp: 3;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 3;
        overflow: hidden;
    }
}
</style>
