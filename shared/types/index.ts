export interface Record {
    id: string
}

export interface Voteable extends Record {
    score: number
    votes: {
        positive: string[]
        misleading: string[]
        negative: string[]
        awards: string[]
        saves: string[]
    }
}

export interface Page<T> {
    items: T[]
    pageSize: number
    offset: number
    more: boolean
}

export interface Sortable extends Record, Voteable {
    time: string
    visits: number
}

export const roleValues = ["admin", "author", "developer", "moderator"] as const
export type Role = typeof roleValues[number]
export type Trait = "confirmed" | "verified"

export interface User extends Voteable {
    name: string
    photo?: string
    visible?: boolean
    link?: string
    description?: string
    topics: string[]
    followers: string[]
    following: string[]
    dateJoined: string
    visits: number
    tokens: number
    roles: Role[]
    traits: Trait[]
}

export interface Profile extends Omit<User, "topics"> {
    alerts: string[]
    topics: {
        following: string[]
        moderates: string[]
    }
    membership?: {
        name: string
        tier: number
        status: "active"
    }
}

export type UserSummary = Pick<User, "id" | "name" | "roles">

export interface Publication extends Record {
    name: string
    description?: string
    prompt: {
        visible: boolean
        heading?: string
        message?: string
    }
    status: "active" | "closed"
    owner: UserSummary
    contributors: UserSummary[]
    createdAt: string
    updatedAt?: string
}

export interface SubscriptionTier extends Record {
    name: string
    level: number
    createdAt: string
}

export interface Account extends Record {
    email: string
    password: string
    user: User & string
}

export interface Session extends Record {
    account: Omit<Account, "password"> & string
    time: string
    invalidated: boolean
}

export type SessionIdentity = Pick<User, "id" | "name" | "roles" | "traits">

export interface Registration extends Record {
    email: string
    message?: string
    status: "pending" | "rejected" | "invited" | "revoked" | "redeemed"
    createdAt: string
    invitedAt?: string
    expiresAfter?: string
    expiresAt?: string
    expired: boolean
    redeemedAt?: string
}

export interface AccountConfirmation extends Record {
    account: Account & string
    time: string
    used: boolean
    expired: boolean
}

export interface PasswordReset extends Record {
    account: Account & string
    time: string
    used: boolean
    expired: boolean
}

export interface ReferralClaim extends Record {
    claimant: User & string
    recipient: User & string
    time: string
}

export interface Topic extends Sortable {
    description?: string
    photo?: string
    rules?: string
    status: "active" | "locked"
    posts: Post[]
    links: Link[]
    moderation: {
        maxPostInterval: number
        priorityReportThreshold: number
    }
    threads: Thread[]
    galleries: Gallery[]
    followers: (User & string)[]
    moderators: (User & string)[]
    firstUsed?: string
}

export interface Content extends Voteable {
    user: UserSummary
    time: string
    status: "active" | "archived" | "quarantined" | "deleted"
    title?: string
    description?: string
    tags: ContentTag[]
    topics?: string[]
    edited: boolean
    timeEdited?: string
    moderation: {
        locked?: "item"
        slowed?: number
    }
    access?: {
        tier: Pick<SubscriptionTier, "name" | "level">
        publicExcerpt?: string
    }
}

export interface Post extends Sortable, Content {
    title: string
    content: string
    replyTo?: Pick<Post, "id" | "title" | "tags">
    topics: string[]
    comments: Comment[]
    images: Attachment[]
    previewImage?: Attachment
}

export interface Link extends Sortable, Content {
    url: string
    title: string
    description: string
    preview: {
        title?: string
        description?: string
        canonicalUrl?: string
        imageUrl?: string
    }
    topics: string[]
    comments: Comment[]
}

export interface Comment extends Content {
    context: string
    content: string
    replyTo: string
}

export interface Thread extends Sortable, Content {
    content: string
    quote?: ThreadQuote
    replyTo?: Thread["id"]
    topics: string[]
    replies: Thread[]
    images: Attachment[]
    ancestors?: Thread[]
    chain?: Thread[]
}

export interface ThreadQuote extends Pick<Thread, "id" | "user" | "content" | "tags" | "time" | "images" | "topics" | "votes" | "status" | "visits"> {
    score?: Thread["score"]
    replies?: unknown[]
}

export interface Gallery extends Sortable, Content {
    title: string
    description: string
    topics: string[]
    comments: Comment[]
    images: Attachment[]
}

export type DraftType = "post" | "link" | "thread" | "gallery" | "recording"

export interface Draft extends Record {
    user: string
    type: DraftType
    title?: string
    content?: string
    url?: string
    description?: string
    requiredTier?: string
    publicExcerpt?: string
    previewImage?: string
    quote?: string
    media?: string
    tags: ContentTag[]
    time: string
    replyTo?: string
    topics: string[]
    images: string[]
}

export type MediaExtension = "gif" | "webp" | "png" | "jpeg" | "mp3"

export interface Attachment extends Record {
    url: string
    description?: string
}

export interface Media extends Record {
    user: UserSummary
    linked?: string
    category: "image" | "audio"
    type: MediaExtension
    name: string
    url: string
    time: string
    tokens: number
    votes: Voteable["votes"]
    score?: number
    status?: Content["status"]
    description?: string
    visits?: number
}

export interface Image extends Media {
    category: "image"
    description: string
    status: Content["status"]
    score: number
    visits: number
}

export interface Audio extends Media {
    category: "audio"
    type: "mp3"
}

export interface Recording extends Content {
    media?: Audio
    title: string
    description: string
    topics: string[]
    visits: number
    comments: Comment[]
}

export type PublishableContentRecord =
    | (Post & string)
    | (Link & string)
    | (Gallery & string)
    | (Recording & string)

export interface PublicationContent extends Record {
    publication: string
    content: PublishableContentRecord
    requiredTier?: SubscriptionTier & string
    publicExcerpt?: string
    createdAt: string
}

export interface Moderation extends Record {
    subject: (Post | Link | Gallery | Comment | Thread | Recording) & string
    locked?: "item"
    slowed?: number
}

export interface ModerationRequest extends Record {
    topic: Topic["id"]
    user: UserSummary
    approvals: string[]
    denials: string[]
    closed: boolean
}

export interface ModeratorLog extends Record {
    actor: User & string
    action: string
    target: Record & string
    details: { [key: string]: unknown }
    time: string
}

export interface ReportHistoryEntry {
    action: string
    message?: string
    user: User & string
    time: string
    changes: { [key: string]: unknown }
}

export interface Report extends Record {
    subject: Record & string & {
        user?: User & string
        name?: string
        content?: string
        context?: string
    }
    owner: Pick<User, "id" | "name">
    topics: string[]
    priority?: boolean
    complaints: {
        user: User & string
        reason: string
        time: string
    }[]
    status: "pending" | "removed" | "appealed" | "denied" | "closed"
    time: string
    moderator?: User & string
    history: ReportHistoryEntry[]
}

export type FeedType = "popular" | "following" | "mutuals"
export type SortType = "new" | "hot" | "top"
export type ContentType = "post" | "link" | "thread" | "gallery"
export type VisibilityMode = "private" | "public"
export type FeedMatchMode = "any" | "all"

export interface Feed extends Record {
    author: UserSummary
    name: string
    description: string
    users: Pick<User, "id" | "name">[]
    topics: (Topic & string)[]
    types: ContentType[]
    mode: FeedMatchMode
    sort: SortType
    visibility: VisibilityMode
    followers: string[]
    time: string
    updated?: string
}

export interface Pin extends Record {
    item: Post | Link | Thread | Gallery
    scope: "app" | "topic"
    topic?: Topic["id"]
    user: User
    active: boolean
    time: string
}

export interface Notification extends Record {
    recipient: User & string
    context: (Post | Link | Comment | User | Thread | Gallery | Recording | Image | Report | Topic) & string
    message: string
    time: string
    viewed: boolean
}

export interface NotificationPage extends Page<Notification> {
    total: number
}

export interface Alert extends Record {
    user: User & string
    target: (User | Topic | Publication) & string
}

export const contentTagValues = ["nsfw", "spoiler"] as const
export type ContentTag = typeof contentTagValues[number]
export const tagActionValues = ["show", "mask", "filter"] as const
export type TagAction = typeof tagActionValues[number]

export interface UserSettings extends Record {
    user: User & string
    feed: {
        type: FeedType
        sort: SortType
    }
    comments: {
        sort: SortType
    }
    content: {
        visibility: {
            nsfw?: TagAction
            spoiler?: TagAction
        }
        filters: {
            muted: string[]
            blocked: string[]
        }
    }
    privacy: {
        profile: "public" | "members" | "private"
    }
    ui: {
        hoverAnimations: boolean
        hintDuration: number
        colorMode: "default" | AppSettings["appearance"]["mode"]
    }
    notifications: {
        inApp: boolean
        email: boolean
    }
}

export interface AppSettings extends Record {
    admin: {
        setup: boolean
        access: {
            private: boolean
        }
        accounts: {
            usernameChanges: boolean
            changeCooldown: string
            sessionDuration: string
        }
        registration: {
            mode: "public" | "request" | "invite"
            inviteExpiry: string
        }
    }
    about: {
        summary: string
    }
    appearance: {
        mode: "light" | "dark"
        allowModeSwitch: boolean
        colors: {
            primary: string
            secondary: string
            link: string
            linkAlt: string
            info: string
            infoAlt: string
            success: string
            successAlt: string
            warning: string
            warningAlt: string
            danger: string
            dangerAlt: string
            light: string
            dark: string
        }
    }
    email: {
        support: string
        additional: string
        spool: {
            dailyLimit: number
            batchLimit: number
            maxRetries: number
        }
    }
    moderation: {
        perTopic: number
        threshold: number
        slowModes: number[]
    }
    content: {
        visibility: {
            [tag in ContentTag]: TagAction
        }
    }
    voting: {
        enabled: boolean
        misleading: boolean
        negative: boolean
    }
    topics: {
        perSubmission: number
        restrict: boolean
        allowed: string[]
    }
    feeds: {
        search: boolean
        discover: boolean
        saved: boolean
        topics: boolean
        posts: boolean
        links: boolean
        threads: boolean
        images: boolean
        audio: boolean
        video: boolean
        polls: boolean
        hot: {
            recency: number
            window?: number
        }
    }
    posts: {
        enabled: boolean
    }
    links: {
        enabled: boolean
    },
    threads: {
        enabled: boolean
    }
    publications: {
        enabled: boolean
        contributors: boolean
        home: boolean
        feed: boolean
        threads: {
            enabled: boolean
        }
    }
    media: {
        tokens: {
            enabled: boolean
        }
        images: {
            enabled: boolean
            uploadLimit: number
            attachments: {
                posts: boolean
                threads: boolean
                threadLimit: number
            }
        }
        gallery: {
            enabled: boolean
        }
        audio: {
            enabled: boolean
            uploadLimit: number
        }
        video: {
            enabled: boolean
            uploadLimit: number
        }
    }
    polls: {
        enabled: boolean
    },
    tokens: {
        enabled: boolean
    },
    payments: {
        checkout: {
            enabled: boolean
        }
        store: {
            enabled: boolean
        }
        products: {
            enabled: boolean
        }
        subscriptions: {
            enabled: boolean
        }
    }
    misc: {
        feedback: {
            enabled: boolean
            allowAnonymous: boolean
        }
    }
}

export interface Feedback extends Record {
    user?: User & string
    content: string
    time: string
    dismissed: boolean
}

export interface Error extends Record {
    status: number
    description: string
    request: {
        id?: string
        path?: string
        method?: string
        durationMs?: number
        headers?: {
            ip?: string
            origin?: string
            host?: string
            refererOrigin?: string
            userAgent?: string
        }
    }
    time: string
    user: User & string
    stack: string
    data: { [key: string]: unknown }
}

export interface ScheduledTask extends Record {
    paused: boolean
    running?: boolean
    interval: number
    updatedAt: string
    updatedBy?: Pick<User, "id" | "name">
    runs: ScheduledTaskRun[]
}

export interface ScheduledTaskRun {
    id: string
    trigger: "startup" | "interval" | "manual"
    actor?: UserSummary
    startedAt: string
    completedAt?: string
    outcome: "success" | "failure" | "skipped"
}