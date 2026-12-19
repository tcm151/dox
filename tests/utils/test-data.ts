import { randomUUID } from "node:crypto"
import type { Comment, Gallery, Image, Link, Post, Profile, Thread, Topic } from "../../shared/types"
import type { UpdateUserSettingsRequest } from "../../shared/types/requests"
import { isObject, isValidProfile } from "../../shared/utils/Validator"

export type TSession = {
    user: Profile
    accessToken: string
}

export type TExampleServer = {
    users: Record<string, TSession>
}

export type TExampleData = {
    topics: Topic["id"][]
    posts: Post["id"][]
    comments: Comment["id"][]
    threads: Thread["id"][]
    links: Link["id"][]
    galleries: Gallery["id"][]
    images: Image["id"][]
}

export function isValidExampleServer(value: unknown): value is TExampleServer {
    if (!isObject(value)) return false

    const users = value.users
    return isObject(users)
        && Object.values(users).length > 0
        && Object.values(users).every(isValidSession)
}

export function isValidSession(value: unknown): value is TSession {
    if (!isObject(value)) return false

    const session = value as Record<string, unknown>
    return typeof session.accessToken === "string" && isValidProfile(session.user)
}

const exampleDataRecordPrefixes = {
    topics: "topic:",
    posts: "post:",
    comments: "comment:",
    threads: "thread:",
    links: "link:",
    galleries: "gallery:",
    images: "media:",
} as const

export function isValidExampleData(value: unknown): value is TExampleData {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return false

    const data = value as Record<string, unknown>
    return Object.entries(exampleDataRecordPrefixes).every(([key, prefix]) => {
        const ids = data[key]
        return Array.isArray(ids)
            && ids.length > 0
            && ids.every((id: unknown) => typeof id === "string" && id.startsWith(prefix) && id.length > prefix.length)
    })
}

const uniqueTestIdMaxLength = 32

export function uniqueTestId(length = uniqueTestIdMaxLength) {
    if (!Number.isInteger(length) || length < 1 || length > uniqueTestIdMaxLength) {
        throw new RangeError(`Test ID length must be an integer from 1 to ${uniqueTestIdMaxLength}.`)
    }

    return randomUUID().replaceAll("-", "").slice(0, length)
}

export function toUserSettingsUpdate(settings: UpdateUserSettingsRequest): UpdateUserSettingsRequest {
    const { notifications, feed, comments, privacy, ui, content: { visibility } } = settings
    return { notifications, feed, comments, privacy, ui, content: { visibility } }
}
