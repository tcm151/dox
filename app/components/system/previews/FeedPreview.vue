<script setup lang="ts">
import type { ContentType, Feed, SortType } from "@@/shared/types"

const props = defineProps<{
    feed: Feed
}>()

const emit = defineEmits<{
    (event: "refresh"): void
}>()

const contentTypeLabels: Record<ContentType, string> = {
    post: "Posts",
    link: "Links",
    thread: "Threads",
    gallery: "Galleries",
}

const contentTypeIcons: Record<ContentType, string> = {
    post: "fa-file",
    link: "fa-link",
    thread: "fa-comment",
    gallery: "fa-image",
}

const sortLabels: Record<SortType, string> = {
    new: "New",
    hot: "Hot",
    top: "Top",
}
</script>

<template>
    <article class="saved-feed-preview box column g-3 p-5 hover-shadow">
        <header class="row wrap inline between g-2">
            <h2 class="thick clickable" @click="navigateTo(`/feeds/${extractId(feed.id)}`)">
                {{ props.feed.name }}
            </h2>
            <FeedOptions :feed="props.feed" @refresh="emit('refresh')" />
        </header>
        <div class="row wrap g-1">
            <div class="row wrap f-1 g-1" role="group" :aria-label="`Filters for ${props.feed.name}`">
                <div class="row wrap f-1 g-1">
                    <Tag v-for="user in props.feed.users" :key="user.id" class="info f-1" icon="fa-user" :label="user.name" title="User filter" />
                    <TopicTag v-for="topic in props.feed.topics" :key="topic" class="f-1" :topic="topic" />
                    <Tag class="meta" icon="fa-filter" :label="props.feed.mode === 'any' ? 'Any' : 'All'" title="User/topic match mode" />
                    <Tag class="meta" icon="fa-sort" :label="sortLabels[props.feed.sort]" title="Default sort" />
                </div>
                <div class="row fill f-1 b-0 g-1">
                    <Tag v-if="props.feed.visibility === 'public'" class="meta" icon="fa-globe" label="Public" />
                    <Tag v-else class="meta" icon="fa-lock" label="Private" />
                    <Tag class="meta" icon="fa-users" :label="`${props.feed.followers.length} followers`" />
                    <Tag v-for="type in props.feed.types" :key="type" class="meta" :icon="contentTypeIcons[type]" :label="contentTypeLabels[type]" />
                    <UserTag class="meta" :user="props.feed.author" />
                </div>
            </div>
        </div>
        <Markdown compact class="content preview" :content="props.feed.description" />
    </article>
</template>

<style scoped lang="scss">
.saved-feed-preview {
    min-width: 0;
    overflow: hidden;
}
</style>
