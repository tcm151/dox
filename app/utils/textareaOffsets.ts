// The textarea counts CRLF as one character; the draft keeps both.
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
