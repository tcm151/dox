<script setup lang="ts">
import type { Attachment } from '@@/shared/types'

const maxGridTiles = 3

const props = defineProps<{
    images?: Attachment[]
}>()

const images = computed(() => props.images ?? [])
const visibleImages = computed(() => images.value.slice(0, maxGridTiles + 1))
const leadingImages = computed(() => visibleImages.value.slice(0, maxGridTiles - 1))
const stackedImages = computed(() => visibleImages.value.slice(maxGridTiles - 1))
const gridTileCount = computed(() => Math.min(visibleImages.value.length, maxGridTiles))
const remainingImageCount = computed(() => Math.max(0, images.value.length - maxGridTiles))
const slides = computed(() => images.value.map((image, index) => ({
    id: image.id,
    url: image.url,
    alt: image.description ?? `Image ${index + 1}`,
    description: image.description,
})))

const viewerIndex = ref<number>()
const viewer = useTemplateRef<HTMLElement>("viewer")
const slideshow = useTemplateRef("slideshow")
const returnFocus = ref<HTMLElement | null>(null)

function tileLabel(index: number) {
    return `View Image ${index + 1} of ${images.value.length}`
}

async function openViewer(index: number) {
    returnFocus.value = document.activeElement instanceof HTMLElement ? document.activeElement : null
    viewerIndex.value = index
    await nextTick()
    viewer.value?.focus()
}

function handleViewerClick(event: MouseEvent) {
    const target = event.target
    if (!(target instanceof Element) || target.closest("button")) return

    const image = target.closest("img.image")
    if (!(image instanceof HTMLImageElement) || !image.naturalWidth || !image.naturalHeight) {
        closeViewer()
        return
    }

    const bounds = image.getBoundingClientRect()
    const scale = Math.min(bounds.width / image.naturalWidth, bounds.height / image.naturalHeight)
    const width = image.naturalWidth * scale
    const height = image.naturalHeight * scale
    const left = bounds.left + (bounds.width - width) / 2
    const top = bounds.top + (bounds.height - height) / 2
    const insideImage = event.clientX >= left
        && event.clientX <= left + width
        && event.clientY >= top
        && event.clientY <= top + height

    if (!insideImage) closeViewer()
}

function closeViewer() {
    viewerIndex.value = undefined
    const previousFocus = returnFocus.value
    returnFocus.value = null
    if (previousFocus?.isConnected) previousFocus.focus()
}

function handleViewerKeydown(event: KeyboardEvent) {
    if (event.key === "Escape") {
        event.stopPropagation()
        closeViewer()
        return
    }
    if (event.key === "ArrowLeft") {
        event.preventDefault()
        slideshow.value?.moveImage(-1)
        return
    }
    if (event.key === "ArrowRight") {
        event.preventDefault()
        slideshow.value?.moveImage(1)
        return
    }
    trapTabFocus(viewer.value, event)
}

watch(() => images.value.map(image => image.id), () => {
    viewerIndex.value = undefined
})
</script>

<template>
    <section v-if="images?.length" class="thread-images" aria-label="Thread images">
        <div class="tiles br-medium" :class="`count-${gridTileCount}`">
            <button v-for="(image, index) in leadingImages" :key="image.id" class="tile br-medium" type="button" :aria-label="tileLabel(index)" @click.stop="openViewer(index)">
                <img class="br-medium" :src="image.url" :alt="image.description ?? ''" loading="lazy" decoding="async">
            </button>
            <div v-if="stackedImages.length" class="tile-stack" :class="{ split: stackedImages.length > 1 }">
                <button v-for="(image, index) in stackedImages" :key="image.id" class="tile br-medium" type="button" :aria-label="tileLabel(index + maxGridTiles - 1)" @click.stop="openViewer(index + maxGridTiles - 1)">
                    <img class="br-medium" :src="image.url" :alt="image.description ?? ''" loading="lazy" decoding="async">
                    <span v-if="index === stackedImages.length - 1 && remainingImageCount" class="overflow grid center" aria-hidden="true">+{{ remainingImageCount }}</span>
                </button>
            </div>
        </div>
        <Teleport to="body">
            <OverlayTransition>
                <aside v-if="viewerIndex !== undefined" ref="viewer" class="image-viewer background column center" role="dialog" aria-modal="true" aria-label="Thread Image Viewer" tabindex="-1" @keydown="handleViewerKeydown" @click="handleViewerClick">
                    <button class="close grid center p-0" type="button" aria-label="Close Image Viewer" @click.stop="closeViewer">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                    <ImageSlideshow ref="slideshow" class="stage-frame" :images="slides" :start-index="viewerIndex" label="Thread images" />
                </aside>
            </OverlayTransition>
        </Teleport>
    </section>
</template>

<style scoped lang="scss">
.thread-images {
    min-width: 0;

    .tiles {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        grid-template-rows: repeat(2, minmax(0, 1fr));
        gap: 0.5rem;
        aspect-ratio: 2 / 1;
        overflow: hidden;
    }

    .tile {
        --tile-border-width: 2px;
        position: relative;
        min-width: 0;
        min-height: 0;
        padding: 0;
        border: var(--tile-border-width) solid var(--light-1);
        overflow: hidden;
        background: var(--light-1);
        cursor: pointer;
    }

    .count-2 > .tile,
    .count-3 > .tile:first-child {
        grid-row: span 2;
    }

    .tile-stack {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        min-width: 0;
        min-height: 0;

        &.split {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 0.5rem;
        }
    }

    .count-1 {
        aspect-ratio: auto;
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto;

        .tile {
            display: flex;
            align-items: center;
            justify-content: center;
        }

        img {
            width: auto;
            min-width: min(16rem, 100%);
            max-width: 100%;
            height: auto;
            max-height: min(65vh, 48rem);
            object-fit: contain;
        }
    }

    img {
        display: block;
        width: 100%;
        height: 100%;
        border-radius: calc(0.5rem - var(--tile-border-width)) !important;
        object-fit: cover;
    }

    .overflow {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        color: var(--light-0);
        background: color-mix(in srgb, var(--dark) 68%, transparent);
        font-size: 1.5rem;
        font-weight: bold;
        pointer-events: none;
    }
}

aside.image-viewer {
    position: fixed;
    inset: 0;
    z-index: 9999;
    overflow: hidden;
    background: color-mix(in srgb, var(--dark) 82%, transparent);
    backdrop-filter: blur(0.5rem);

    .close {
        position: absolute;
        top: 0.75rem;
        left: 0.75rem;
        z-index: 1;
        width: 2.5rem;
        aspect-ratio: 1;
        border-radius: 50%;
        color: var(--light-0);
        background: color-mix(in srgb, var(--dark) 68%, transparent);

        i {
            font-size: 1.25rem;
        }
    }

    .stage-frame {
        width: min(96vw, 90rem);

        :deep(.stage) {
            height: min(88vh, 64rem);
            background: transparent;
        }
    }
}
</style>
