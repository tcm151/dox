import type { ContentType, ContentTag, FeedMatchMode, SortType, Topic, VisibilityMode } from "./index"

export interface RegisterRequest {
    email: string
    username: string
    password: string
    referral?: string
    registration?: string
}

export interface CreatePostRequest {
    title: string
    content: string
    tags?: ContentTag[]
    replyTo?: string
    topics: string[]
    images?: string[]
}

export interface CreateCommentRequest {
    context: string
    content: string
    replyTo: string
    tags?: ContentTag[]
}

export interface CreateThreadRequest {
    content: string
    tags?: ContentTag[]
    topics: string[]
    images?: string[]
}

export interface CreateLinkRequest {
    title: string
    description?: string
    url: string
    tags?: ContentTag[]
    topics: string[]
}

export interface PublishGalleryRequest {
    images: string[]
    title: string
    description: string
    tags?: ContentTag[]
    topics: string[]
}

export interface PublishRecordingRequest {
    media: string
    title: string
    description: string
    tags?: ContentTag[]
    topics: string[]
}

export interface CreateDraftRequest {
    title: string
    content: string
    tags?: ContentTag[]
    replyTo?: string
    topics: string[]
    images?: string[]
}

export interface UpdateDraftRequest {
    title: string
    content: string
    tags?: ContentTag[]
    topics: string[]
}

export interface SavedFeedInput {
    name: string
    description: string
    users: string[]
    topics: string[]
    types: ContentType[]
    mode: FeedMatchMode
    sort: SortType
    visibility: VisibilityMode
}

export interface UpdateTopicRequest {
    description: string
    moderation: Topic["moderation"]
    rules: string
}
