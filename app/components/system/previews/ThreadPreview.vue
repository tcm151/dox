<script setup lang="ts">
import type { ThreadPreview } from '@@/shared/types/previews'

const props = defineProps<{
    thread: ThreadPreview
    pinned?: boolean
}>()
</script>

<template>
    <article class="thread clickable box background animate hover-shadow" :class="{ pinned }">
        <div class="main box column g-2 p-3" @click="navigateTo(`/thread/${extractId(thread.id)}`)">
            <ContentMetadata :content="thread" :pinned="pinned" />
            <ContentVisibility :tags="thread.tags">
                <Markdown compact class="content preview" :content="thread.content" />
                <ThreadImages :images="thread.images" />
            </ContentVisibility>
            <aside v-if="thread.quote" class="br-medium border-subtle column g-2 p-3">
                <ContentMetadata :content="thread.quote" />
                <ContentVisibility :tags="thread.quote.tags">
                    <Markdown compact class="content preview" :content="thread.quote.content" />
                </ContentVisibility>
            </aside>
        </div>
    </article>
</template>

<style scoped lang="scss">
.thread {
    .main {
        overflow: hidden;
    }

    &.pinned .main {
        border: 2px solid var(--secondary-2);
    }
}

</style>