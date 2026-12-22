import type { PostPreview } from "@@/shared/types/previews"

export function usePostPreviewImage(post: () => PostPreview, membershipRequired: () => boolean) {
    const failedUrl = ref<string>()
    const previewElement = ref<HTMLImageElement>()
    
    const image = computed(() => {
        const { previewImage, images } = post()
        if (previewImage) return previewImage.url === failedUrl.value ? undefined : previewImage
        if (!membershipRequired()) return images[0]
    })

    watch(() => post().previewImage?.url, () => {
        failedUrl.value = undefined
    })

    function hideFailedPreview(image: HTMLImageElement) {
        const url = post().previewImage?.url
        if (url && image.getAttribute("src") === url) failedUrl.value = url
    }

    function setElement(element: unknown) {
        previewElement.value = element instanceof HTMLImageElement ? element : undefined
    }

    function onError(event: Event) {
        if (event.currentTarget instanceof HTMLImageElement) hideFailedPreview(event.currentTarget)
    }

    onMounted(() => {
        const image = previewElement.value
        if (image?.complete && image.naturalWidth === 0) hideFailedPreview(image)
    })

    return reactive({ image, setElement, onError })
}
