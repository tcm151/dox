<script setup lang="ts">
import type { RecordingPreview } from "@@/shared/types/previews"

defineProps<{
    recording: RecordingPreview
    pinned?: boolean
}>()
</script>

<template>
    <article class="recording-preview box background animate hover-shadow" :class="{ pinned }">
        <div class="main box column g-2 p-3">
            <ContentMetadata :content="recording" :pinned="pinned" />
            <ContentVisibility :tags="recording.tags">
                <h3 class="title text left">
                    <NuxtLink :to="`/recording/${extractId(recording.id)}`">{{ recording.title }}</NuxtLink>
                </h3>
                <Markdown v-if="recording.description" compact class="content preview" :content="recording.description" />
            </ContentVisibility>
        </div>
    </article>
</template>

<style scoped lang="scss">
.recording-preview {
    min-width: 0;
    overflow: hidden;

    .title {
        overflow-wrap: anywhere;
    }

    &.pinned .main {
        border: 2px solid var(--secondary-2);
    }
}
</style>
