<script setup lang="ts">
import type { GalleryPreview, LinkPreview, MultiPreviewItem, PostPreview, RecordingPreview, SearchComment, ThreadPreview } from '@@/shared/types/previews'

const props = defineProps<{
    item: MultiPreviewItem
    pinned?: boolean
}>()


</script>

<template>
    <template v-if="item.id?.split(':')[0] == 'comment'">
        <SearchCommentPreview :comment="(item as SearchComment)" />
    </template>
    <template v-else-if="item.id?.split(':')[0] == 'post'">
        <PostPreview :post="(item as PostPreview)" :pinned="pinned" />
    </template>
    <template v-else-if="item.id?.split(':')[0] == 'link'">
        <LinkPreview :link="(item as LinkPreview)" :pinned="pinned" />
    </template>
    <template v-else-if="item.id?.split(':')[0] == 'gallery'">
        <GalleryPreview :gallery="(item as GalleryPreview)" :pinned="pinned" />
    </template>
    <template v-else-if="item.id?.split(':')[0] == 'recording'">
        <RecordingPreview :recording="(item as RecordingPreview)" :pinned="pinned" />
    </template>
    <template v-else-if="item.id?.split(':')[0] == 'thread'">
        <ThreadPreview :thread="(item as ThreadPreview)" :pinned="pinned" />
    </template>
</template>


<style scoped lang="scss">
</style>