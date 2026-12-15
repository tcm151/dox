<script setup lang="ts">
import type { FeedType, Pin } from "@@/shared/types"

const session = getSession()
const settings = useSettings()
const preferences = useFeedPreferences()

const pins = await useDatasource<Pin[]>("/api/feed/pinned")

const feedType = ref<FeedType>("popular")
const feeds: FeedType[] = ["popular", "following", "mutuals"]
let changedFeed = false

watch(preferences.homeFeed, (value) => {
    if (!changedFeed) feedType.value = session.isAuthenticated ? value : "popular"
}, { immediate: true })
watch(
    [() => session.user.id, () => session.isAuthenticated],
    () => {
        changedFeed = false
        feedType.value = session.isAuthenticated ? preferences.homeFeed.value : "popular"
    },
    { flush: "sync" },
)

function toggleFeedType() {
    if (!session.isAuthenticated) return

    const index = feeds.findIndex(f => f == feedType.value)
    changedFeed = true
    feedType.value = feeds[index + 1] ?? "popular"
}
</script>

<template>
    <PublicationHome v-if="settings.app.publications.enabled" />
    <div v-else class="content-width feed column g-2 p-4">
        <ul v-if="pins.data.value && pins.data.value.length > 0" class="column g-2">
            <li v-for="pin in pins.data.value" :key="pin.id">
                <MultiPreview :item="pin.item" pinned />
            </li>
        </ul>
        <HomeFeed :key="feedType" :feed-type="feedType">
            <template #buttons>
                <button v-if="settings.app.feeds.saved" class="primary" title="Discover Feeds" @click="navigateTo('/feeds/discover')">
                    <i class="fa-solid fa-compass" aria-hidden="true"></i>
                </button>
                <button v-if="session.isAuthenticated && settings.app.feeds.saved" class="primary" title="Your Feeds" @click="navigateTo('/feeds/saved')">
                    <i class="fa-solid fa-list-ul" aria-hidden="true"></i>
                </button>
                <button class="primary text capitalize f-1 b-0" :disabled="!session.isAuthenticated" @click="toggleFeedType">
                    {{ feedType }}
                </button>
            </template>
        </HomeFeed>
    </div>
</template>
