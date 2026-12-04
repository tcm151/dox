<script setup lang="ts">
import type { Feed } from "@@/shared/types"

definePageMeta({ layout: "simple" })

const feeds = useAuthenticatedDatasource<Feed[]>("/api/feed")
</script>

<template>
    <article class="content-width column g-2 p-4 f-1">
        <header class="row wrap inline between g-2">
            <h1>Your Feeds</h1>
            <div class="row inline g-2">
                <button class="primary" @click="navigateTo('/feeds/discover')">
                    <i class="fa-solid fa-compass" aria-hidden="true"></i>
                    <span>Discover</span>
                </button>
                <button class="primary" @click="navigateTo('/feeds/builder')">
                    <i class="fa-solid fa-book" aria-hidden="true"></i>
                    <span>Create Feed</span>
                </button>
            </div>
        </header>
        <section class="column g-2">
            <p v-if="feeds.status.value === 'pending'" role="status">Loading your feeds...</p>
            <p v-else-if="feeds.status.value === 'error'" class="negative" role="alert">Unable to load your feeds.</p>
            <p v-else-if="!feeds.data.value?.length">You haven't saved any feeds yet.</p>
            <ul v-else class="column g-2 f-1 saved-feed-list">
                <li v-for="feed in feeds.data.value" :key="feed.id">
                    <FeedPreview :feed="feed" @refresh="feeds.refresh()" />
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
</style>
