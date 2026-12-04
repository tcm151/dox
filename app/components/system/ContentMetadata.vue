<script setup lang="ts">
import type { Content } from "@@/shared/types"
import type { ContentMetadataPreview } from "@@/shared/types/previews"
import { parseRecordId } from "@@/shared/utils/records"

type ContentMetadataItem = Omit<ContentMetadataPreview, "moderation" | "score"> & {
    moderation?: Content["moderation"]
}

const props = defineProps<{
    content: ContentMetadataItem
    pinned?: boolean
}>()

const thread = computed(() => "replies" in props.content ? props.content : undefined)
const topics = computed(() => props.content.topics ?? [])
const moderation = computed(() => props.content.moderation)
const archived = computed(() => props.content.status === "archived")
const quarantined = computed(() => props.content.status === "quarantined")
const awards = computed(() => props.content.votes.awards?.length)
const saves = computed(() => props.content.votes.saves?.length)
const images = computed(() => props.content.images?.length)
const edited = computed(() => props.content.edited ? props.content.timeEdited : undefined)

const readableTime = computed(() => props.content.time.split(".")[0]?.replace("T", " "))

// TODO could be remove and replaced with table name
const moderationType = computed(() => {
    if (parseRecordId(props.content.id)?.table === "recording") return "content"
    return thread.value ? "thread" : "discussion"
})

const responses = computed(() => {
    if (props.content.replies) return props.content.replies.length
    if (props.content.comments) return props.content.comments.length
    return 0
})

</script>

<template>
    <header class="row wrap g-1">
        <Votes class="f-0" :target="content" />
        <div v-if="topics.length" class="row wrap f-2 g-1">
            <TopicTag v-for="topic in topics" class="f-3 b-0" :key="topic" :topic="topic" />
        </div>
        <div class="row f-1 wrap g-1">
            <UserTag v-if="content.user" class="f-2 b-0" :user="content.user" />
            <Tag v-if="pinned" class="meta secondary inverted" icon="fa-thumbtack" title="Pinned" />
            <Tag v-if="archived" class="meta secondary inverted" icon="fa-folder-closed" title="Archived" />
            <Tag v-if="awards" class="meta secondary inverted" icon="fa-crown" :label="awards" title="Awards" />
            <Tag v-if="saves" class="meta secondary inverted" icon="fa-bookmark" :label="saves" title="Saves" />
            <Tag v-if="images" class="meta secondary inverted" icon="fa-image" :label="images" title="Images" />
            <Tag class="meta secondary inverted" icon="fa-chart-simple" :label="content.visits" title="Visits" />
            <Tag class="meta secondary inverted" icon="fa-comment" :label="responses" title="Responses" />
            <Tag class="meta secondary inverted" icon="fa-stopwatch" :label="formatDate(content.time)" :title="readableTime" />
            <Tag v-if="edited" class="meta secondary inverted" icon="fa-eraser" :label="formatDate(edited)" title="Edited" />
            <Tag v-if="quarantined" class="danger" icon="fa-trash" label="Removed" title="Quarantined" />
            <ModerationState v-if="moderation" :moderation="moderation" :content-type="moderationType" />
            <slot name="actions" />
        </div>
    </header>
</template>

<style scoped lang="scss">
header {
    min-width: 0;
}
</style>