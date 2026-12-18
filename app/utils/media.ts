import type { Audio, Image } from "@@/shared/types"
import { mediaBytesPerToken } from "@@/shared/utils/tokens"

export const calculateTokens = (file: File | null) => {
    if (!file) {
        return 0
    }
    else {
        return Math.round(file.size / mediaBytesPerToken)
    }
}

function packageFiles(file: File) {
    const data = new FormData()
    data.append(file.name, file)
    const description = (file as File & { description?: string }).description
    if (description) data.append("description", description)
    return data
}

type MediaType = "image" | "audio"
type AudioMedia = Audio
type ImageUploadOptions = { headers?: HeadersInit; linked?: Image["linked"] }

function uploadMediaFile(file: File | undefined, mediaType: "image", options?: ImageUploadOptions): Promise<Image | undefined>
function uploadMediaFile(file: File | undefined, mediaType: "audio"): Promise<AudioMedia | undefined>
function uploadMediaFile(file: File | undefined, mediaType: MediaType): Promise<Image | AudioMedia | undefined>
async function uploadMediaFile(file: File | undefined, mediaType: MediaType, options?: ImageUploadOptions): Promise<Image | AudioMedia | undefined> {
    const hints = useHints()
    const settings = useSettings()

    if (mediaType == "image" && !settings.app.media.images.enabled) {
        hints.addMessage("Image uploads are not enabled.")
        return
    }
    if (mediaType == "audio" && !settings.app.media.audio.enabled) {
        hints.addMessage("Audio uploads are not enabled.")
        return
    }
    
    if (!file) {
        hints.addWarning("Please select a file.")
        return
    }
    
    let maxSize = 0;
    if (mediaType === "image") {
        maxSize = settings.app.media.images.uploadLimit
    }
    if (mediaType === "audio") {
        maxSize = settings.app.media.audio.uploadLimit
    }

    const fileSize = file.size / 1_048_576
    if (fileSize > maxSize) {
        hints.addWarning(`File is ${fileSize}MB, the upload limit is ${maxSize}MB.`)
        return
    }

    try {
        if (mediaType === "audio") {
            const result = await useApi<{ media: AudioMedia, tokens: number }>(`/api/${mediaType}/upload`, {
                body: packageFiles(file),
            })
            hints.addSuccess(`Uploaded file "${file.name}".`)
            return result.media
        }

        const result = await useApi<{ media: Image, tokens: number }>(`/api/${mediaType}/upload`, {
            body: packageFiles(file),
            headers: options?.headers,
            query: options?.linked === undefined ? undefined : { linked: options.linked },
        })
        hints.addSuccess(`Uploaded file "${file.name}" [${result.tokens} tokens]`)
        return result.media
    }
    catch (error: any) {
        hints.addError(`Failed to upload file "${file.name}"`, error)
        return
    }
}

export function uploadMedia(files: FileList, mediaType: "image"): Promise<Image | undefined>
export function uploadMedia(files: FileList, mediaType: "audio"): Promise<AudioMedia | undefined>
export function uploadMedia(files: FileList, mediaType: MediaType) {
    return uploadMediaFile(files?.[0], mediaType)
}

export function useImageUploader({ storageKey, multiple = true }: { storageKey?: string; multiple?: boolean } = {}) {
    const hints = useHints()
    const session = getSession()

    const files = ref<File[] | null>(null)
    const { open: openFileDialog, reset: resetFileDialog, onChange } = useFileDialog({
        accept: "image/*",
        multiple,
    })
    onChange((selectedFiles) => {
        files.value = selectedFiles ? Array.from(selectedFiles) : null
    })

    const uploading = ref<boolean>(false)
    const uploaded = storageKey === undefined ? ref<Image[]>([]) : useSessionStorage<Image[]>(storageKey, [])

    function select() {
        if (!hasTrait(session.user, "confirmed")) {
            hints.addWarning("You must confirm your account before uploading images.")
            return
        }
        openFileDialog()
    }

    function removePendingFile(file: File) {
        if (!files.value) return
        const remainingFiles = files.value.filter(selectedFile => selectedFile !== file)
        if (remainingFiles.length === 0) {
            cancel()
            return
        }
        files.value = remainingFiles
    }

    async function upload(file: File, options?: ImageUploadOptions) {
        if (!files.value?.includes(file)) {
            hints.addWarning("Please select an image.")
            return
        }

        uploading.value = true
        try {
            const result = await uploadMediaFile(file, "image", options)
            if (!result) return

            if (multiple) uploaded.value.push(result)
            else uploaded.value = [result]

            removePendingFile(file)
            return result
        }
        finally {
            uploading.value = false
        }
    }

    function cancel() {
        resetFileDialog()
        files.value = null
    }

    async function remove(image: Image, headers?: HeadersInit) {
        await useApi(`/api/image/${extractId(image.id)}/delete`, { headers })
        uploaded.value = uploaded.value.filter(i => i !== image)
        hints.addSuccess(`You have been refunded ${image.tokens} tokens.`)
    }

    function copy(image: Image) {
        const altText = (image.description ?? "")
            .replace(/\\/g, "\\\\")
            .replace(/\[/g, "\\[")
            .replace(/\]/g, "\\]")
        navigator.clipboard.writeText(`![${altText}](${image.url})`)
        hints.addSuccess("Copied image in markdown syntax.")
    }

    return reactive({
        files,
        uploading,
        uploaded,
        select,
        upload,
        cancel,
        removePendingFile,
        remove,
        copy,
    })
}