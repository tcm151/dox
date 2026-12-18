import { parseRecordId } from "./records"

const viewTables = ["comment", "gallery", "image", "link", "post", "recording", "thread", "topic", "user"]
const discussionTables = ["gallery", "link", "post", "recording"]

export function getRecordContextPath(context: string): string | undefined {
    const record = parseRecordId(context)
    if (!record) return undefined

    const route = record.table === "media" ? "image" : record.table
    if (!viewTables.includes(route)) return undefined

    return `/${route}/${encodeURIComponent(record.id)}`
}

export function getCommentDiscussionPath(context: string, subject: string): string | undefined {
    const discussion = parseRecordId(context)
    const comment = parseRecordId(subject)
    if (!discussion || !discussionTables.includes(discussion.table) || comment?.table !== "comment") return undefined

    return `/${discussion.table}/${encodeURIComponent(discussion.id)}#${encodeURIComponent(subject)}`
}
