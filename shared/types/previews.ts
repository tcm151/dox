import type {
    Alert,
    Attachment,
    Content,
    Gallery,
    Link,
    Post,
    Publication,
    Recording,
    Sortable,
    Thread,
    ThreadQuote,
    UserSummary,
    Voteable,
} from "./index"

export type PublicationDetails = Pick<Publication, "id" | "name" | "description" | "prompt">

export interface AlertPreview {
    target: {
        id: Alert["target"]
        name?: string
    }
}

export interface ContentMetadataPreview extends Pick<Content, "id" | "user" | "time" | "votes" | "status" | "topics" | "moderation" | "access">, Pick<Sortable, "score" | "visits"> {
    images?: Attachment[]
    comments?: unknown[]
    replies?: unknown[]
    edited?: boolean
    timeEdited?: string
}

export interface PostPreview extends ContentMetadataPreview {
    title: Post["title"]
    content: Post["content"]
    tags: Post["tags"]
    replyTo?: NonNullable<Post["replyTo"]>
    images: Attachment[]
    previewImage?: Post["previewImage"]
}

export interface LinkPreview extends ContentMetadataPreview {
    title: Link["title"]
    description: Link["description"]
    url: Link["url"]
    preview: Link["preview"]
    tags: Link["tags"]
}

export interface ThreadPreview extends ContentMetadataPreview {
    content: Thread["content"]
    tags: Thread["tags"]
    images: Attachment[]
    quote?: ThreadQuote
}

export interface GalleryPreview extends ContentMetadataPreview {
    title: Gallery["title"]
    description: Gallery["description"]
    tags: Gallery["tags"]
    images: Attachment[]
}

export interface RecordingPreview extends ContentMetadataPreview {
    title: Recording["title"]
    description: Recording["description"]
    tags: Recording["tags"]
}

export interface SearchComment extends Pick<Voteable, "id" | "votes"> {
    user: UserSummary
    tags: Content["tags"]
    context: Pick<Content, "id" | "description" | "tags"> & { title: string }
    content: string
    time: string
    edited: boolean
    timeEdited?: string
    moderation: Content["moderation"]
}

export type SearchResult = (
    | PostPreview
    | LinkPreview
    | ThreadPreview
    | GalleryPreview
    | RecordingPreview
    | SearchComment
) & {
    search: {
        exact: boolean
        score: number
    }
}

export type MultiPreviewItem =
    | Content
    | Sortable
    | SearchComment
