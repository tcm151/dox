type FindMatch = { start: number, end: number }

export function findTextMatches(content: string, query: string): FindMatch[] {
    if (!query) return []

    const literal = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const pattern = new RegExp(literal, "giu")
    const matches: FindMatch[] = []
    for (let match = pattern.exec(content); match; match = pattern.exec(content)) {
        matches.push({ start: match.index, end: pattern.lastIndex })
    }
    return matches
}

export function replaceTextMatches(content: string, matches: FindMatch[], replacement: string, activeStart: number) {
    let updated = ""
    let end = 0
    let caret = activeStart
    for (const match of matches) {
        updated += content.slice(end, match.start) + replacement
        end = match.end
        if (match.start === activeStart) caret = updated.length
    }
    return { updated: updated + content.slice(end), caret }
}

// Keep draft offsets for replacement; the textarea counts CRLF as one character.
export function toContentOffset(content: string, textareaOffset: number) {
    let offset = textareaOffset
    for (const lineBreak of content.matchAll(/\r\n/g)) {
        if (lineBreak.index >= offset) break
        offset++
    }
    return offset
}

export function toTextareaOffset(content: string, contentOffset: number) {
    return content.slice(0, contentOffset).replace(/\r\n/g, "\n").length
}
