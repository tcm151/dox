import { computed, toValue, type MaybeRefOrGetter } from "vue"
import type { Content, Link } from "@@/shared/types"
import { parseRecordId } from "@@/shared/utils/records"
import { renderMarkdownText } from "./markdown"

type ContentKind = "post" | "link" | "thread" | "gallery" | "recording"

export interface ContentMetadataSource extends Pick<Content, "id" | "user" | "title" | "description" | "access"> {
    content?: string
    images?: { url: string; description?: string }[]
    preview?: Link["preview"]
    url?: string
}

interface ContentMetadataOptions {
    baseUrl: string
    origin: string
    path: string
    siteTitle: string
}

interface ContentSeoMetadata {
    title: string
    description: string
    author?: string
    canonicalUrl: string
    imageUrl?: string
    imageAlt?: string
    twitterCard: "summary" | "summary_large_image"
}

const contentKinds: ContentKind[] = ["post", "link", "thread", "gallery", "recording"]
const contentLabels: Record<ContentKind, string> = {
    post: "Post",
    link: "Link",
    thread: "Thread",
    gallery: "Gallery",
    recording: "Recording",
}

const maxTitleLength = 128
const maxDescriptionLength = 256

function isContentKind(value: string | undefined): value is ContentKind {
    return contentKinds.some(kind => kind === value)
}

function getContentKind(content: ContentMetadataSource | null | undefined, path: string): ContentKind | undefined {
    const table = content ? parseRecordId(content.id)?.table : undefined
    const routeKind = path.split(/[/?#]/).filter(Boolean)[0]
    const kind = table ?? routeKind
    return isContentKind(kind) ? kind : undefined
}

function firstNonEmpty(values: (string | undefined)[]) {
    return values.find(value => value?.trim())?.trim()
}

function plainText(value: string | undefined) {
    return renderMarkdownText(value?.trim())
}

function safeLinkDescription(value: string | undefined) {
    if (!value) return undefined

    try {
        const url = new URL(value)
        if (url.protocol !== "http:" && url.protocol !== "https:") return undefined
        url.username = ""
        url.password = ""
        url.search = ""
        url.hash = ""
        return url.href
    }
    catch {
        return undefined
    }
}

function getDescriptionSource(content: ContentMetadataSource | null | undefined, kind: ContentKind | undefined) {
    if (!content) return undefined
    if (content.access) return content.access.publicExcerpt

    switch (kind) {
        case "post":
        case "thread":
            return firstNonEmpty([content.content, content.description])
        case "link":
            return firstNonEmpty([
                content.description,
                content.preview?.description,
                content.preview?.title,
                safeLinkDescription(content.url),
            ])
        case "gallery":
        case "recording":
            return content.description
        default:
            return content.description
    }
}

function getTitle(content: ContentMetadataSource | null | undefined, kind: ContentKind | undefined, siteTitle: string) {
    const title = content?.title?.trim()
    if (title) return title

    if (kind === "thread" && content?.user.name.trim()) return `Thread by ${content.user.name.trim()}`
    return kind ? `${contentLabels[kind]} on ${siteTitle}` : siteTitle
}

function getImageUrl(content: ContentMetadataSource | null | undefined, kind: ContentKind | undefined, baseUrl: string, origin: string) {
    if (!content || content.access) return undefined

    const source = kind === "link"
        ? content.preview?.imageUrl
        : content.images?.[0]?.url
    if (!source?.trim()) return undefined

    const base = new URL(baseUrl || origin)
    const image = new URL(source, base)
    if (image.username || image.password) return undefined
    if (image.protocol !== "https:" && image.origin !== base.origin) return undefined
    return image.href
}

export function createContentSeoMetadata(content: ContentMetadataSource | null | undefined, options: ContentMetadataOptions): ContentSeoMetadata {
    const siteTitle = options.siteTitle.trim() || "ClassicForum"
    const kind = getContentKind(content, options.path)
    const title = getTitle(content, kind, siteTitle).slice(0, maxTitleLength).trim()
    const description = plainText(getDescriptionSource(content, kind)) || title
    const baseUrl = options.baseUrl || options.origin
    const canonicalPath = options.path.startsWith("/") && !options.path.startsWith("//") ? options.path : "/"
    const canonical = new URL(canonicalPath, baseUrl)
    canonical.search = ""
    canonical.hash = ""
    const imageUrl = getImageUrl(content, kind, baseUrl, options.origin)
    const imageAlt = imageUrl
        ? firstNonEmpty([
            content?.images?.[0]?.description,
            content?.preview?.title,
            content?.title,
            title,
        ])?.slice(0, maxTitleLength)
        : undefined

    return {
        title,
        description: description.slice(0, maxDescriptionLength).trim(),
        author: content?.user.name.trim() || undefined,
        canonicalUrl: canonical.href,
        imageUrl,
        imageAlt,
        twitterCard: imageUrl ? "summary_large_image" : "summary",
    }
}

export function useContentSeoMetadata(content: MaybeRefOrGetter<ContentMetadataSource | null | undefined>) {
    const config = useRuntimeConfig()
    const route = useRoute()
    const requestUrl = useRequestURL()
    const metadata = computed(() => createContentSeoMetadata(toValue(content), {
        baseUrl: config.public.baseUrl,
        origin: requestUrl.origin,
        path: route.path,
        siteTitle: config.public.site.title,
    }))

    useSeoMeta({
        title: () => metadata.value.title,
        description: () => metadata.value.description,
        author: () => metadata.value.author,
        ogType: "article",
        ogTitle: () => metadata.value.title,
        ogDescription: () => metadata.value.description,
        ogUrl: () => metadata.value.canonicalUrl,
        ogImage: () => metadata.value.imageUrl,
        ogImageAlt: () => metadata.value.imageAlt,
        twitterCard: () => metadata.value.twitterCard,
        twitterTitle: () => metadata.value.title,
        twitterDescription: () => metadata.value.description,
        twitterImage: () => metadata.value.imageUrl,
        twitterImageAlt: () => metadata.value.imageAlt,
    })

    useHead({
        link: [{ rel: "canonical", href: () => metadata.value.canonicalUrl }],
    })
}
