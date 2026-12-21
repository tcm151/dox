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

const lockLabel = computed(() => {
    if (!moderation.value?.locked) return ""
    if (moderationType.value === "comment") return "Direct replies locked"
    if (moderationType.value === "thread") return "Thread replies locked"
    if (moderationType.value === "content") return "Content locked"
    return "Comments locked"
})

const slowModeLabel = computed(() => {
    const interval = moderation.value?.slowed
    if (!interval) return ""
    const duration = interval % 60 === 0 ? `${interval / 60} min` : `${interval} sec`
    return `Slow mode: ${duration}`
})

</script>

<template>
    <header class="content-metadata row wrap g-1">
        <Votes class="f-0" :target="content" />
        <div v-if="topics.length || content.user" class="row wrap f-max g-1">
            <TopicTag v-for="topic in topics" class="f-2" :key="topic" :topic="topic" />
            <UserTag v-if="content.user" class="f-1" :user="content.user" />
        </div>
        <div class="row wrap f-auto fill g-1" :class="{ 'f-2': true }">
            <Tag v-if="pinned" class="secondary" icon="fa-thumbtack" title="Pinned" />
            <Tag v-if="archived" class="secondary" icon="fa-folder-closed" title="Archived" />
            <Tag v-if="awards" class="secondary" icon="fa-crown" :label="awards" title="Awards" />
            <Tag v-if="saves" class="secondary" icon="fa-bookmark" :label="saves" title="Saves" />
            <Tag v-if="images && content.id.split(':')[0] == 'gallery'" class="secondary" icon="fa-image" :label="images" title="Images" />
            <slot name="between" />
            <Tag v-if="content.visits !== undefined" class="secondary" icon="fa-chart-simple" :label="content.visits" title="Visits" />
            <Tag v-if="moderationType !== 'comment'" class="secondary" icon="fa-comment" :label="responses" title="Responses" />
            <Tag class="secondary" icon="fa-stopwatch" :label="formatDate(content.time)" :title="formatAs('date-medium', props.content.time)" />
            <!-- <Tag v-if="edited" class="secondary" icon="fa-eraser" :title="formatAs('date-medium', edited)" /> -->
            <Tag v-if="quarantined" class="danger" icon="fa-trash-can" title="Removed" />
            <slot name="actions" />
            <template v-if="lockLabel || slowModeLabel">
                <Tag v-if="lockLabel" class="danger b-0" icon="fa-lock" :title="lockLabel" />
                <Tag v-if="slowModeLabel" class="warning b-0" icon="fa-hourglass-half" :title="slowModeLabel" />
            </template>
        </div>
    </header>
</template>

<style scoped lang="scss">
.content-metadata {
    min-width: 0;

    .f-auto {
        flex: 1 1 fit-content;
        // align-self: flex-start;
        min-width: 0;
    }
}
</style>