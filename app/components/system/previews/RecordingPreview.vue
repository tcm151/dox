<script setup lang="ts">
import type { RecordingPreview } from "@@/shared/types/previews"

defineProps<{
    recording: RecordingPreview
    pinned?: boolean
}>()
</script>

<template>
    <PreviewShell class="recording-preview" :to="`/recording/${extractId(recording.id)}`" :link-label="`Open recording: ${recording.title}`" :pinned="pinned">
        <div class="main box column g-2 p-3">
            <ContentMetadata :content="recording" :pinned="pinned" />
            <ContentVisibility :tags="recording.tags">
                <h3 class="title text left">
                    {{ recording.title }}
                </h3>
                <Markdown v-if="recording.description" compact class="content preview" :content="recording.description" />
            </ContentVisibility>
        </div>
    </PreviewShell>
</template>

<style scoped lang="scss">
.recording-preview {
    min-width: 0;
    overflow: hidden;

    .title {
        overflow-wrap: anywhere;
    }

}
</style>
