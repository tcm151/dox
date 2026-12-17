<script setup lang="ts">
import type { Gallery } from '@@/shared/types'

const settings = useSettings()
const galleries = useFeedDatasource<Gallery>("/api/gallery", {
    sorting: true,
})
</script>

<template>
    <div class="content-width feed column g-2 p-4">
        <Feed :items="galleries">
            <template #buttons>
                <button v-if="settings.canPublishGalleries" type="button" class="primary px-5" @click="openEditor('image')">
                    <i class="fa-solid fa-images" aria-hidden="true"></i>
                    <span>Submit</span>
                </button>
            </template>
            <template #item="gallery">
                <GalleryPreview :gallery="gallery" />
            </template>
        </Feed>
    </div>
</template>