const contextLabels: Record<string, string> = {
    recording: "Recording",
    comment: "Comment",
    gallery: "Gallery",
    image: "Image",
    link: "Link",
    post: "Post",
    report: "Appeal",
    thread: "Thread",
    topic: "Topic",
    user: "Profile",
}

export function getNotificationContextLabel(context: string): string {
    const contextType = context.split(":", 1)[0] ?? ""
    return contextLabels[contextType] ?? "Context"
}
