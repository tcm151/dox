export type ParsedRecordId = {
    table: string
    id: string
}

export function parseRecordId(value: string): ParsedRecordId | undefined {
    const match = /^(\w+):([\w-]+)$/.exec(value)
    if (!match) return undefined

    return { table: match[1]!, id: match[2]! }
}

export function extractId(id: string | undefined) {
    return parseRecordId(id ?? "")?.id
}

const viewTables = ["comment", "gallery", "image", "link", "post", "recording", "thread", "topic", "user"]
const discussionTables = ["gallery", "link", "post", "recording"]

export function getRecordPath(context: string, subject?: string): string | undefined {
    const record = parseRecordId(context)
    if (!record) return undefined

    if (subject) {
        const comment = parseRecordId(subject)
        if (!discussionTables.includes(record.table) || comment?.table !== "comment") return undefined
        return `/${record.table}/${encodeURIComponent(record.id)}#${encodeURIComponent(subject)}`
    }
    else {
        const route = record.table === "media" ? "image" : record.table
        if (!viewTables.includes(route)) return undefined
        return `/${route}/${encodeURIComponent(record.id)}`
    }

}