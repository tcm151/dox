import type { AppSettings } from "@@/shared/types"

export type WizardProfileId = "classic-forum" | "discussion-threads" | "personal-blog"
export type WizardSettingPath =
    | "posts.enabled"
    | "threads.enabled"
    | "links.enabled"
    | "polls.enabled"
    | "media.gallery.enabled"
    | "media.audio.enabled"
    | "media.video.enabled"
    | "media.images.attachments.posts"
    | "media.images.attachments.threads"
    | "feeds.posts"
    | "feeds.threads"
    | "feeds.links"
    | "feeds.topics"
    | "feeds.discover"
    | "feeds.saved"
    | "feeds.images"
    | "feeds.audio"
    | "feeds.video"
    | "feeds.polls"
    | "publications.enabled"
    | "publications.home"
    | "publications.feed"
    | "publications.threads.enabled"
    | "voting.enabled"
    | "voting.misleading"
    // TODO include topics.restrict as a wizard option, to help guide a more curated experience

interface Setting {
    path: WizardSettingPath
    value: boolean
}

export interface WizardProfile {
    id: WizardProfileId
    name: string
    description: string
    details: readonly string[]
    access: {
        private: boolean
        registration: AppSettings["admin"]["registration"]["mode"]
    }
    content: WizardContentSettings
    changes: readonly Setting[]
}

export interface WizardContentSettings {
    posts: boolean
    threads: boolean
    links: boolean
    galleries: boolean
    recordings: boolean
    video: boolean
    polls: boolean
}

export interface WizardContentType {
    key: keyof WizardContentSettings
    path: WizardSettingPath
    feedPath: WizardSettingPath
    label: string
    description: string
}

const contentTypes: readonly WizardContentType[] = [
    { key: "posts", path: "posts.enabled", feedPath: "feeds.posts", label: "Posts", description: "Publish long form content in markdown, with comments and replies." },
    { key: "threads", path: "threads.enabled", feedPath: "feeds.threads", label: "Threads", description: "Start threaded conversations like Twitter or Bluesky." },
    { key: "links", path: "links.enabled", feedPath: "feeds.links", label: "Links", description: "Share links to content from other websites with previews." },
    { key: "galleries", path: "media.gallery.enabled", feedPath: "feeds.images", label: "Galleries", description: "Publish collections of images, with comments." },
    { key: "recordings", path: "media.audio.enabled", feedPath: "feeds.audio", label: "Recordings", description: "Publish audio recordings or podcasts with comments." },
    // { key: "video", path: "media.video.enabled", feedPath: "feeds.video", label: "Video", description: "Video publishing is unfinished and may be unstable." },
    // { key: "polls", path: "polls.enabled", feedPath: "feeds.polls", label: "Polls", description: "Poll publishing is unfinished and may be unstable." },
]

export interface SettingChange {
    path: string
    label: string
    before: unknown
    value: unknown
}

const profiles: readonly WizardProfile[] = [
    {
        id: "classic-forum",
        name: "Classic Forum",
        description: "An old school forum built around topics, posts, links, and images.",
        details: [
            "Mixed content types are gathered into a centralized Home feed.",
            "Topics are added to content for organization and discovery.",
            "Moderation is focused around topics, with dedicated moderators for each topic.",
            "Users can follow, vote, and comment on content submitted by others, including misleading votes.",
            "Posts, links, and galleries are enabled by default, and you can customize additional types in the Content step.",
            "The Token economy, Store page, Checkout, and paid Memberships start off; opt in to payment features in the Payments step.",
            "Access remains public with open registration.",
        ],
        access: {
            private: false,
            registration: "public"
        },
        content: {
            posts: true,
            threads: false,
            links: true,
            galleries: true,
            recordings: false,
            video: false,
            polls: false,
        },
        changes: [
            { path: "feeds.topics", value: true },
            { path: "feeds.discover", value: true },
            { path: "feeds.saved", value: false },
            { path: "publications.enabled", value: false },
            { path: "media.images.attachments.posts", value: true },
            { path: "voting.enabled", value: true },
            { path: "voting.misleading", value: true },
        ],
    },
    {
        id: "discussion-threads",
        name: "Discussion Threads",
        description: "A thread-first social conversation space, with topics and personalized custom feeds for organizing discussions.",
        details: [
            "Threads are the primary publishing type, with image attachments enabled by default.",
            "Standalone posts, links, galleries, and recordings start off; choose any types you want enabled in the Content step.",
            "The Home, Following, and Mutuals feeds are the focus, but personalized custom feeds can help members build focused timelines.",
            "Users can follow one another, comment, and vote. Misleading votes are off, while other moderation settings remain unchanged.",
            "The Token economy, Store page, Checkout, and paid Memberships start off; opt in to payment features in the Payments step.",
            "Access remains public with open registration.",
        ],
        access: {
            private: false,
            registration: "public"
        },
        content: {
            posts: false,
            threads: true,
            links: false,
            galleries: false,
            recordings: false,
            video: false,
            polls: false,
        },
        changes: [
            { path: "feeds.topics", value: true },
            { path: "feeds.discover", value: true },
            { path: "feeds.saved", value: true },
            { path: "publications.enabled", value: false },
            { path: "media.images.attachments.posts", value: true },
            { path: "media.images.attachments.threads", value: true },
            { path: "voting.enabled", value: true },
            { path: "voting.misleading", value: false },
        ],
    },
    {
        id: "personal-blog",
        name: "Personal Blog",
        description: "A publication-focused personal blog for posts, galleries, recordings, and optional paid membership offers.",
        details: [
            "Publication mode is enabled, with posts, galleries, and recordings available by default.",
            "Topics group content, and the editorial homepage shows the latest stories. Classic Feed starts off.",
            "Members can follow one another and comment. Voting and misleading votes are disabled; other moderation settings remain unchanged.",
            "The Token economy, Store page, Checkout, and paid Memberships start off; opt in to payment features in the Payments step.",
            "Email newsletters are planned, not available in this profile yet.",
            "Access remains public with open registration.",
        ],
        access: {
            private: false,
            registration: "public"
        },
        content: {
            posts: true,
            threads: false,
            links: false,
            galleries: true,
            recordings: true,
            video: false,
            polls: false,
        },
        changes: [
            { path: "feeds.topics", value: true },
            { path: "feeds.discover", value: true },
            { path: "feeds.saved", value: true },
            { path: "publications.enabled", value: true },
            { path: "publications.home", value: true },
            { path: "publications.feed", value: false },
            { path: "publications.threads.enabled", value: false },
            { path: "media.images.attachments.posts", value: true },
            { path: "voting.enabled", value: false },
            { path: "voting.misleading", value: false },
        ],
    },
]

const settingLabels: Partial<Record<string, string>> = {
    "posts.enabled": "Post publishing",
    "threads.enabled": "Thread publishing",
    "links.enabled": "Link publishing",
    "polls.enabled": "Poll publishing",
    "media.images.enabled": "Image uploads",
    "media.gallery.enabled": "Gallery publishing",
    "media.audio.enabled": "Recording publishing",
    "media.video.enabled": "Video publishing",
    "media.images.attachments.posts": "Post image attachments",
    "media.images.attachments.threads": "Thread image attachments",
    "tokens.enabled": "Token economy",
    "media.tokens.enabled": "Charge tokens for media uploads",
    "feeds.posts": "Posts feed",
    "feeds.threads": "Threads feed",
    "feeds.links": "Links feed",
    "feeds.topics": "Topics feed",
    "feeds.discover": "Home feed",
    "feeds.saved": "Personal custom feeds",
    "feeds.images": "Gallery feed",
    "feeds.audio": "Recordings feed",
    "feeds.video": "Video feed",
    "feeds.polls": "Poll feed",
    "publications.enabled": "Publication mode",
    "publications.home": "Editorial homepage",
    "publications.feed": "Classic Feed in publication mode",
    "publications.threads.enabled": "Community threads in publication mode",
    "voting.enabled": "Voting",
    "voting.misleading": "Misleading votes",
    "payments.store.enabled": "Store",
    "payments.checkout.enabled": "Checkout purchases",
    "payments.subscriptions.enabled": "Membership offers",
    "admin.access.private": "Private access",
    "admin.registration.mode": "Registration mode",
}

function getProfile(profileId: WizardProfileId): WizardProfile {
    const profile = profiles.find(candidate => candidate.id === profileId)
    if (!profile) throw new Error(`Unknown admin setup profile: ${profileId}`)
    return profile
}

function applyProfile(settings: AppSettings, profileId: WizardProfileId): void {
    const profile = getProfile(profileId)
    settings.admin.access.private = profile.access.private
    settings.admin.registration.mode = profile.access.registration
    for (const type of contentTypes) {
        setContentType(settings, type.key, profile.content[type.key])
    }
    setValue(settings, "media.video.enabled", profile.content.video)
    setValue(settings, "feeds.video", profile.content.video)
    setValue(settings, "polls.enabled", profile.content.polls)
    setValue(settings, "feeds.polls", profile.content.polls)
    for (const change of profile.changes) setValue(settings, change.path, change.value)
}

function setContentType(settings: AppSettings, key: keyof WizardContentSettings, enabled: boolean): void {
    const type = contentTypes.find(candidate => candidate.key === key)
    if (!type) throw new Error(`Unknown admin setup content type: ${key}`)
    setValue(settings, type.path, enabled)
    setValue(settings, type.feedPath, enabled)
    if (key === "galleries" && enabled) settings.media.images.enabled = true
}

function getChanges(before: AppSettings, after: AppSettings): SettingChange[] {
    const changes: SettingChange[] = []
    gatherChanges(before, after, "", changes)
    return changes
}

function completeWizard(settings: AppSettings): AppSettings {
    const updated = structuredClone(settings)
    updated.admin.setup = true
    return updated
}

function gatherChanges(before: unknown, after: unknown, parentPath: string, changes: SettingChange[]): void {
    if (parentPath === "admin.setup") return

    if (isSettingsObject(before) && isSettingsObject(after)) {
        const keys = new Set([...Object.keys(before), ...Object.keys(after)])
        for (const key of keys) {
            const path = parentPath ? `${parentPath}.${key}` : key
            gatherChanges(before[key], after[key], path, changes)
        }
        return
    }

    if (Object.is(before, after) || JSON.stringify(before) === JSON.stringify(after)) return
    changes.push({
        path: parentPath,
        label: settingLabels[parentPath] ?? parentPath,
        before,
        value: after,
    })
}

function isSettingsObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
}

function setValue(settings: AppSettings, path: WizardSettingPath, value: boolean): void {
    switch (path) {
        case "posts.enabled": settings.posts.enabled = value; break
        case "threads.enabled": settings.threads.enabled = value; break
        case "links.enabled": settings.links.enabled = value; break
        case "polls.enabled": settings.polls.enabled = value; break
        case "media.gallery.enabled": settings.media.gallery.enabled = value; break
        case "media.audio.enabled": settings.media.audio.enabled = value; break
        case "media.video.enabled": settings.media.video.enabled = value; break
        case "media.images.attachments.posts": settings.media.images.attachments.posts = value; break
        case "media.images.attachments.threads": settings.media.images.attachments.threads = value; break
        case "feeds.posts": settings.feeds.posts = value; break
        case "feeds.threads": settings.feeds.threads = value; break
        case "feeds.links": settings.feeds.links = value; break
        case "feeds.topics": settings.feeds.topics = value; break
        case "feeds.discover": settings.feeds.discover = value; break
        case "feeds.saved": settings.feeds.saved = value; break
        case "feeds.images": settings.feeds.images = value; break
        case "feeds.audio": settings.feeds.audio = value; break
        case "feeds.video": settings.feeds.video = value; break
        case "feeds.polls": settings.feeds.polls = value; break
        case "publications.enabled": settings.publications.enabled = value; break
        case "publications.home": settings.publications.home = value; break
        case "publications.feed": settings.publications.feed = value; break
        case "publications.threads.enabled": settings.publications.threads.enabled = value; break
        case "voting.enabled": settings.voting.enabled = value; break
        case "voting.misleading": settings.voting.misleading = value; break
    }
}

export function useSetupWizard() {
    return {
        profiles,
        contentTypes,
        applyProfile,
        completeWizard,
        getChanges,
        getProfile,
        setContentType,
    }
}
