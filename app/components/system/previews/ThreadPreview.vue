<script setup lang="ts">
import type { ThreadPreview } from '@@/shared/types/previews'

const props = defineProps<{
    thread: ThreadPreview
    pinned?: boolean
}>()

function openThread(event: MouseEvent | KeyboardEvent, threadId: string) {
    event.stopPropagation()
    if (event.target instanceof Element && event.target.closest("a")) return
    return navigateTo(`/thread/${extractId(threadId)}`)
}
</script>

<template>
    <PreviewShell class="thread" :to="`/thread/${extractId(thread.id)}`" :link-label="`Open thread by ${thread.user.name}`" :pinned="pinned">
        <div class="main box column g-2 p-3">
            <ContentMetadata :content="thread" :pinned="pinned" />
            <ContentVisibility :tags="thread.tags">
                <Markdown compact class="content preview" :content="thread.content" />
                <ThreadImages :images="thread.images" />
            </ContentVisibility>
            <aside v-if="thread.quote" class="br-medium border-subtle column g-2 p-3 clickable" role="link" tabindex="0" aria-label="Open quoted thread" @click="openThread($event, thread.quote.id)" @keydown.enter.self="openThread($event, thread.quote.id)">
                <ContentMetadata :content="thread.quote" />
                <ContentVisibility :tags="thread.quote.tags">
                    <Markdown compact class="content preview" :content="thread.quote.content" />
                    <ThreadImages :images="thread.quote.images" />
                </ContentVisibility>
            </aside>
        </div>
    </PreviewShell>
</template>

<style scoped lang="scss">
.thread {
    .main {
        overflow: hidden;
    }
}

</style>