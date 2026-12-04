<script setup lang="ts">
import type { GalleryPreview } from "@@/shared/types/previews"

const props = defineProps<{
    gallery: GalleryPreview
    pinned?: boolean
}>()

const imageSlides = computed(() => props.gallery.images.map((image, index) => ({
    id: image.id,
    url: image.url,
    alt: image.description || `${props.gallery.description || "Gallery"} image ${index + 1}`,
})))
</script>

<template>
    <PreviewShell class="gallery" :to="`/gallery/${extractId(gallery.id)}`" :link-label="`Open gallery: ${gallery.title}`" :pinned="pinned">
        <div class="main box column p-3">
            <ContentMetadata class="mb-2" :content="gallery" :pinned="pinned" />
            <ContentVisibility :tags="gallery.tags">
                <h3 class="title text left mb-2">{{ gallery.title }}</h3>
                <ImageSlideshow :images="imageSlides" label="Gallery images" fit-height />
            </ContentVisibility>
        </div>
    </PreviewShell>
</template>

<style scoped lang="scss">
.main {
    overflow: hidden;
}

.title {
    overflow-wrap: anywhere;
}

</style>