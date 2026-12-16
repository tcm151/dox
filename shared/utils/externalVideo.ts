export interface ExternalVideoEmbed {
    provider: "YouTube" | "Streamable"
    embedUrl: string
    sourceUrl: string
}

const youtubeHosts = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtu.be"])
const shortYoutubeHosts = new Set(["youtu.be", "www.youtu.be"])
const streamableHosts = new Set(["streamable.com", "www.streamable.com"])
const youtubeIdPattern = /^[A-Za-z0-9_-]{11}$/
const streamableIdPattern = /^[A-Za-z0-9]{4,20}$/

export function parseExternalVideoUrl(value: string): ExternalVideoEmbed | undefined {
    if (!value || value.length > 2048) return

    let url: URL
    try {
        url = new URL(value)
    }
    catch {
        return
    }

    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) return

    if (youtubeHosts.has(url.hostname)) {
        const videoId = getYoutubeVideoId(url)
        if (!videoId) return

        return {
            provider: "YouTube",
            embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`,
            sourceUrl: url.href,
        }
    }

    if (streamableHosts.has(url.hostname)) {
        const match = /^\/(?:e\/)?([A-Za-z0-9]{4,20})\/?$/.exec(url.pathname)
        const videoId = match?.[1]
        if (!videoId || !streamableIdPattern.test(videoId)) return

        return {
            provider: "Streamable",
            embedUrl: `https://streamable.com/e/${videoId}?autoplay=1`,
            sourceUrl: url.href,
        }
    }
}

function getYoutubeVideoId(url: URL): string | undefined {
    if (shortYoutubeHosts.has(url.hostname)) {
        const match = /^\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname)
        return match?.[1]
    }

    if (url.pathname === "/watch") {
        const ids = url.searchParams.getAll("v")
        return ids.length === 1 && youtubeIdPattern.test(ids[0]!) ? ids[0] : undefined
    }

    const match = /^\/(?:shorts|embed)\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname)
    return match?.[1]
}
