<script setup lang="ts">
import { rules } from "@@/shared/utils/Validator"

interface MediaFile extends File {
    description?: string
}

const props = defineProps<{
    media: FileList | File[]
    loading?: boolean
    allowRemoval?: boolean
    remainingCapacity?: number
}>()

const emit = defineEmits<{
    (event: "upload", file: File): void
    (event: "close"): void
    (event: "remove", file: File): void
}>()

const selectedIndex = ref(0)
const selectedItem = computed(() => props.media[selectedIndex.value] as MediaFile | undefined)
const descriptionEditorKey = ref(0)
watch([() => props.media, selectedIndex], () => descriptionEditorKey.value++)
watch(() => props.media.length, (length) => {
    selectedIndex.value = Math.min(selectedIndex.value, Math.max(0, length - 1))
})

const capacityStatus = computed(() => {
    const capacity = props.remainingCapacity
    if (capacity === undefined) return
    return { message: `Attachments: ${props.media.length}/${capacity}.`, color: "info", role: "status" }
})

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
    : "min(92vw, 64rem)")
const mediaUrls = new Map<File, string>()

function moveSelection(direction: -1 | 1) {
    if (props.media.length < 2) return
    selectedIndex.value = (selectedIndex.value + direction + props.media.length) % props.media.length
}

function removeSelectedFile() {
    const file = selectedItem.value
    if (!file || props.media.length < 2) return
    selectedIndex.value = Math.min(selectedIndex.value, props.media.length - 2)
    emit("remove", file)
}

function uploadSelectedFile() {
    const file = selectedItem.value
    if (!file) return

    if (mediaCategory.value === "image") {
        // File properties aren't reactive; read the description that will be uploaded.
        const validation = useValidation()
            .match(file.description ?? "", rules.image.description, "Description")

        if (!validation.report()) return
    }

    emit("upload", file)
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
    <Window title="Media Uploader" :width="windowWidth" :height="mediaCategory === 'image' ? '40rem' : undefined" @close="emit('close')">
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
                <MarkdownEditor :key="descriptionEditorKey" bounded class="f-1" label="Description" :rows="4" :max-length="mediaCategory === 'image' ? rules.image.description.maxLength : undefined" v-model="description" />
            </section>
        </div>
        <StatusBanner v-if="capacityStatus" class="p-3 mt-2" :status="capacityStatus" />
        <footer class="row inline g-2 mt-2">
            <button v-if="media.length > 1" class="link" @click="moveSelection(-1)">
                <i class="fa-solid fa-caret-left"></i>
            </button>
            <button v-if="allowRemoval && media.length > 1" type="button" class="link" aria-label="Remove Selected File" :disabled="loading" @click="removeSelectedFile">
                <i class="fa-solid fa-trash-can" aria-hidden="true"></i>
            </button>
            <button class="link f-1" :disabled="loading" @click="uploadSelectedFile">
                <span>Upload</span>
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
        display: flex;
        flex: 1 1 0;
        min-width: 0;
        min-height: 0;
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
        flex: 1 0 auto;

        .form {
            flex: 0 1 clamp(16rem, 25vw, 24rem);
        }
    }

    @media (max-aspect-ratio: 1/1) {
        @include flex-v;

        .form {
            flex: 0 1 auto;
            width: 100%;
        }

        &.has-image .form {
            flex: 0 0 auto;
        }
    }
}

figure.image {
    position: relative;
    width: 100%;
    overflow: hidden;
    background-color: var(--light-1);

    img {
        // Keep the source image's intrinsic size out of the window layout.
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: scale-down;
    }
}

div.field {
    textarea {
        resize: none;
        min-height: 10rem;
    }
}
</style>