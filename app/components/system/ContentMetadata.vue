<script setup lang="ts">
import type { Content } from "@@/shared/types"
import type { ContentMetadataPreview } from "@@/shared/types/previews"
import { parseRecordId } from "@@/shared/utils/records"

type ContentMetadataItem = Omit<ContentMetadataPreview, "moderation" | "score" | "visits"> & {
    moderation?: Content["moderation"]
    visits?: number
}

const props = defineProps<{
    content: ContentMetadataItem
    pinned?: boolean
    compact?: boolean
}>()

const topics = computed(() => props.content.topics ?? [])
const moderation = computed(() => props.content.moderation)
const archived = computed(() => props.content.status === "archived")
const quarantined = computed(() => props.content.status === "quarantined")
const awards = computed(() => props.content.votes.awards?.length)
const saves = computed(() => props.content.votes.saves?.length)
const images = computed(() => props.content.images?.length)
const edited = computed(() => props.content.edited ? props.content.timeEdited : undefined)

const readableTime = computed(() => formatAs("date-medium", props.content.time))

const moderationType = computed(() => {
    const table = parseRecordId(props.content.id)?.table
    if (table === "recording") return "content"
    if (table === "thread" || table === "comment") return table
    return "discussion"
})

const responses = computed(() => {
    if (props.content.replies) return props.content.replies.length
    if (props.content.comments) return props.content.comments.length
    return 0
})

</script>

<template>
    <header class="content-metadata row wrap g-1" :class="{ compact }">
        <Votes class="f-0" :target="content" />
        <div v-if="topics.length" class="row wrap g-1" :class="{ 'f-2': !compact }">
            <TopicTag v-for="topic in topics" :class="{ 'f-3 b-0': !compact }" :key="topic" :topic="topic" />
        </div>
        <div class="row wrap g-1" :class="{ 'f-1': !compact }">
            <UserTag v-if="content.user" :class="{ 'f-2 b-0': !compact }" :user="content.user" />
            <Tag v-if="pinned" class="secondary inverted" icon="fa-thumbtack" title="Pinned" />
            <Tag v-if="archived" class="secondary inverted" icon="fa-folder-closed" title="Archived" />
            <Tag v-if="awards" class="secondary inverted" icon="fa-crown" :label="awards" title="Awards" />
            <Tag v-if="saves" class="secondary inverted" icon="fa-bookmark" :label="saves" title="Saves" />
            <Tag v-if="images" class="secondary inverted" icon="fa-image" :label="images" title="Images" />
            <slot name="between" />
            <Tag v-if="content.visits !== undefined" class="secondary inverted" icon="fa-chart-simple" :label="content.visits" title="Visits" />
            <Tag v-if="moderationType !== 'comment'" class="secondary inverted" icon="fa-comment" :label="responses" title="Responses" />
            <Tag class="secondary inverted" icon="fa-stopwatch" :label="formatDate(content.time)" :title="formatAs('date-medium', props.content.time)" />
            <Tag v-if="edited" class="secondary inverted" icon="fa-eraser" :title="formatAs('date-medium', edited)" />
            <Tag v-if="quarantined" class="danger" icon="fa-trash" label="Removed" title="Quarantined" />
            <slot name="actions" />
            <ModerationState v-if="moderation" :moderation="moderation" :content-type="moderationType" />
        </div>
    </header>
</template>

<style scoped lang="scss">
.content-metadata {
    min-width: 0;

    &.compact {
        width: fit-content;
        max-width: 100%;
    }
}
</style>