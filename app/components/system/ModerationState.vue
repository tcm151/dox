<script setup lang="ts">
import type { Content } from "@@/shared/types"

const props = defineProps<{
    moderation?: Content["moderation"]
    contentType: "discussion" | "comment" | "thread" | "content"
}>()

const lockLabel = computed(() => {
    if (!props.moderation?.locked) return ""
    if (props.contentType === "comment") return "Direct replies locked"
    if (props.contentType === "thread") return "Thread replies locked"
    if (props.contentType === "content") return "Content locked"
    return "Comments locked"
})

const slowModeLabel = computed(() => {
    const interval = props.moderation?.slowed
    if (!interval) return ""
    const duration = interval % 60 === 0 ? `${interval / 60} min` : `${interval} sec`
    return `Slow mode: ${duration}`
})
</script>

<template>
    <div v-if="lockLabel || slowModeLabel" class="row wrap g-1">
        <Tag v-if="lockLabel" type="danger" icon="fa-lock" :title="lockLabel" />
        <Tag v-if="slowModeLabel" type="warning" icon="fa-hourglass-half" :title="slowModeLabel" />
    </div>
</template>