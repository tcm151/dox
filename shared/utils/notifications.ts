import { getRecordContextPath } from "./recordContext"
import { extractId } from "./records"

const contextLabels: Record<string, string> = {
    recording: "Recording",
    comment: "Comment",
    gallery: "Gallery",
    image: "Image",
    media: "Image",
    link: "Link",
    post: "Post",
    report: "Appeal",
    thread: "Thread",
    topic: "Topic",
    user: "Profile",
}

export function getNotificationContextPath(context: string): string | undefined {
    if (context.startsWith("report:")) {
        const id = extractId(context)
        return id ? `/appeal/${encodeURIComponent(id)}` : undefined
    }

    return getRecordContextPath(context)
}

export function getNotificationContextLabel(context: string): string {
    const contextType = context.split(":", 1)[0] ?? ""
    return contextLabels[contextType] ?? "Context"
}
