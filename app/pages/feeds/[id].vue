<script setup lang="ts">
definePageMeta({ layout: "simple", key: route => route.path })

const route = useRoute()
const feedId = computed(() => route.params.id?.toString() ?? "")
const feed = useSavedFeedDatasource(feedId)
</script>

<template>
    <article v-if="feed.definition.data.value" class="content-width column g-2 p-4 f-1">
        <FeedPreview :feed="feed.definition.data.value" @refresh="navigateTo('/feeds/saved')" />
        <Feed :items="feed">
            <template #item="item">
                <MultiPreview :item="item" />
            </template>
        </Feed>
    </article>
    <article v-else class="content-width column g-2 p-4">
        <p v-if="feed.definition.status.value === 'pending' || feed.definition.status.value === 'idle'" class="box p-4" role="status">Loading saved feed...</p>
        <p v-else class="box negative p-4" role="alert">Unable to load this saved feed.</p>
        <button class="link" @click="navigateTo('/feeds/saved')">
            Your Feeds
        </button>
    </article>
</template>