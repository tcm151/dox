<script setup lang="ts">
import type { Feed } from "@@/shared/types"

definePageMeta({ layout: "simple" })

const feeds = useFeedDatasource<Feed>("/api/feed/discover", { server: false })
</script>

<template>
    <article class="content-width column g-2 p-4 f-1">
        <header class="row wrap inline between g-2">
            <h1>Discover Feeds</h1>
            <button class="link" @click="navigateTo('/feeds/saved')">
                Your Feeds
            </button>
        </header>
        <section class="column g-2">
            <p v-if="feeds.status.value === 'pending'" role="status">Loading public feeds...</p>
            <p v-else-if="feeds.status.value === 'error'" class="negative" role="alert">Unable to load public feeds.</p>
            <p v-else-if="!feeds.data.value?.length">No public feeds are available yet.</p>
            <ul v-else class="column g-2">
                <li v-for="feed in feeds.data.value" :key="feed.id">
                    <FeedPreview :feed="feed" @refresh="feeds.refresh()" />
                </li>
            </ul>
            <button v-if="feeds.more.value" type="button" :disabled="feeds.loading.value" @click="feeds.loadMore()">
                {{ feeds.loading.value ? "Loading..." : "Load more" }}
            </button>
        </section>
    </article>
</template>
