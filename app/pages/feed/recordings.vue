<script setup lang="ts">
import type { RecordingPreview } from "@@/shared/types/previews"

const recordings = useFeedDatasource<RecordingPreview>("/api/recording", {
    sorting: true,
})
</script>

<template>
    <div class="content-width feed column g-2 p-4">
        <Feed :items="recordings">
            <template #buttons>
                <button class="primary px-5" @click="navigateTo('/editor/recording')">
                    <i class="fa-solid fa-microphone" aria-hidden="true"></i>
                    <span>Upload</span>
                </button>
            </template>
            <template #item="recording">
                <RecordingPreview :recording="recording" />
            </template>
        </Feed>
    </div>
</template>