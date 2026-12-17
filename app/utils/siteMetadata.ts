export function getSitePreviewImage(configuredImage: string, publicUrl?: URL): string | undefined {
    if (!configuredImage) {
        return publicUrl?.protocol === "https:"
            ? new URL("/images/site-share-card.png", publicUrl.origin).href
            : undefined
    }

    const image = URL.canParse(configuredImage) ? new URL(configuredImage) : undefined
    if (image?.protocol === "https:" && !image.username && !image.password && !image.search && !image.hash) {
        return image.href
    }
}
