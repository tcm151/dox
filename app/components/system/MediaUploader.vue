<script setup lang="ts">

interface MediaFile extends File {
    description: string
}

const props = defineProps<{
    media: FileList
    loading?: boolean
}>()

const emit = defineEmits<{
    (event: "upload"): void
    (event: "close"): void
}>()

const selectedIndex = ref(0)
const selectedItem = computed(() => props.media[selectedIndex.value] as MediaFile | undefined)
const description = computed({
    get: () => selectedItem.value?.description ?? "",
    set: (value) => {
        if (selectedItem.value) selectedItem.value.description = value
    },
})
const mediaCategory = computed(() => {
    const type = selectedItem.value?.type ?? ""
    if (type.startsWith("image/")) return "image"
    if (type.startsWith("audio/")) return "audio"
    return "none"
})
const windowWidth = computed(() => mediaCategory.value === "audio"
    ? "min(92vw, 40rem)"
    : "min(92vw, 96rem)")
const mediaUrls = new Map<File, string>()

function moveSelection(direction: -1 | 1) {
    if (props.media.length < 2) return
    selectedIndex.value = (selectedIndex.value + direction + props.media.length) % props.media.length
}

function getFileSize(bytes: number) {
    if (bytes >= 1_048_576) {
        return `${(bytes / 1_048_576).toFixed(1)} MB`
    }
    if (bytes >= 1_024) {
        return `${(bytes / 1_024).toFixed(1)} KB`
    }
}

function getMediaUrl(image: File) {
    let url = mediaUrls.get(image)
    if (!url) {
        url = URL.createObjectURL(image)
        mediaUrls.set(image, url)
    }
    return url
}

onBeforeUnmount(() => mediaUrls.forEach(url => URL.revokeObjectURL(url)))

</script>

<template>
    <Window title="Media Uploader" :width="windowWidth" @close="emit('close')">
        <div v-if="selectedItem" class="media row g-4" :class="{ 'has-image': mediaCategory === 'image', audio: mediaCategory === 'audio' }">
                <section v-if="mediaCategory === 'image'" class="preview">
                    <figure class="image br-small border-subtle">
                    <img :src="getMediaUrl(selectedItem)" :alt="selectedItem.description">
                    </figure>
                </section>
                <section v-if="mediaCategory === 'audio'">
                    <audio controls :src="getMediaUrl(selectedItem)" />
                </section>
                <section class="form column">
                    <div class="field">
                        <label>File - {{ getFileSize(selectedItem.size) }}</label>
                        <input type="text" v-model="selectedItem.name">
                    </div>
                    <MarkdownEditor :key="selectedIndex" bounded class="f-1" label="Description" :rows="4" v-model="description" />
                </section>
        </div>
        <footer class="row inline g-2 mt-4">
            <button v-if="media.length > 1" class="link" @click="moveSelection(-1)">
                <i class="fa-solid fa-caret-left"></i>
            </button>
            <button class="link f-1" :disabled="loading" @click="emit('upload')">
                <span>Upload <span v-if="media.length > 1">{{ media.length }} files</span></span>
            </button>
            <button v-if="media.length > 1" class="link" @click="moveSelection(1)">
                <i class="fa-solid fa-caret-right"></i>
            </button>
        </footer>
    </Window>
</template>

<style scoped lang="scss">
div.media {
    align-items: stretch;

    .preview {
        flex: 1 1 0;
        min-width: 0;
    }

    .form {
        flex: 1 1 0;
        min-width: 0;
    }

    &.audio {
        @include flex-v;

        > section,
        audio {
            width: 100%;
        }
    }

    &.has-image {
        .form {
            flex: 0 1 clamp(16rem, 25vw, 24rem);
        }
    }

    @media (max-aspect-ratio: 1/1) {
        @include flex-v;

        .preview,
        .form {
            flex: 0 1 auto;
            width: 100%;
        }
    }
}

figure.image {
    display: grid;
    place-items: center;
    width: 100%;
    max-height: min(65vh, 48rem);
    overflow: hidden;
    background-color: var(--secondary-1);

    img {
        display: block;
        width: auto;
        height: auto;
        max-width: 100%;
        max-height: min(65vh, 48rem);
    }
}

div.field {
    textarea {
        resize: none;
        min-height: 10rem;
    }
}
</style>