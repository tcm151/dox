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
    <div class="gallery box background animate hover-shadow" :class="{ pinned }">
        <div class="main clickable box column p-3" @click="navigateTo(`/gallery/${extractId(gallery.id)}`)">
            <ContentMetadata class="mb-2" :content="gallery" :pinned="pinned" />
            <ContentVisibility :tags="gallery.tags">
                <h3 class="title text left mb-2">{{ gallery.title }}</h3>
                <ImageSlideshow :images="imageSlides" label="Gallery images" fit-height />
            </ContentVisibility>
        </div>
    </div>
</template>

<style scoped lang="scss">
.main {
    overflow: hidden;
}

.title {
    overflow-wrap: anywhere;
}

.gallery.pinned .main {
    border: 2px solid var(--secondary-2);
}
</style>