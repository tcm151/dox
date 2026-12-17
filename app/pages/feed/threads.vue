<script setup lang="ts">
import type { Thread } from '@@/shared/types'

const settings = useSettings()
const threads = useFeedDatasource<Thread>("/api/thread", {
    sorting: true,
})
</script>

<template>
    <article class="content-width column g-2 p-4">
        <Feed :items="threads">
            <template #buttons>
                <button v-if="settings.canPublishThreads" type="button" class="primary px-5" @click="openEditor('thread')">
                    <i class="fa-solid fa-feather" aria-hidden="true"></i>
                    <span>Submit</span>
                </button>
            </template>
            <template #item="thread">
                <ThreadPreview :thread="thread" />
            </template>
        </Feed>
    </article>
</template>