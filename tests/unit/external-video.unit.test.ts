import { describe, expect, it } from "vitest"
import { parseExternalVideoUrl } from "../../shared/utils/externalVideo"

describe("external video URL parsing", () => {
    it.each([
        ["YouTube watch", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
        ["YouTube short", "https://youtu.be/dQw4w9WgXcQ"],
        ["YouTube Shorts", "https://m.youtube.com/shorts/dQw4w9WgXcQ"],
        ["YouTube embed", "https://youtube.com/embed/dQw4w9WgXcQ"],
    ])("recognizes %s URLs", (_name, url) => {
        expect(parseExternalVideoUrl(url)).toEqual({
            provider: "YouTube",
            embedUrl: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1",
            sourceUrl: new URL(url).href,
        })
    })

    it.each([
        "https://streamable.com/Ab12Cd",
        "https://www.streamable.com/e/Ab12Cd",
    ])("recognizes Streamable URL %s", (url) => {
        expect(parseExternalVideoUrl(url)).toEqual({
            provider: "Streamable",
            embedUrl: "https://streamable.com/e/Ab12Cd?autoplay=1",
            sourceUrl: new URL(url).href,
        })
    })

    it.each([
        "https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ",
        "https://evil.youtube.com/watch?v=dQw4w9WgXcQ",
        "https://youtube.com@evil.test/watch?v=dQw4w9WgXcQ",
        "https://youtube.com:8443/watch?v=dQw4w9WgXcQ",
        "https://youtube.com/watch?v=short",
        "https://youtube.com/watch?v=dQw4w9WgXcQ&v=aaaaaaaaaaa",
        "https://youtube.com/live/dQw4w9WgXcQ",
        "https://streamable.com.evil.test/Ab12Cd",
        "https://streamable.com/Ab12Cd/extra",
        "ftp://youtube.com/watch?v=dQw4w9WgXcQ",
        "javascript:alert(1)",
        "not a URL",
    ])("does not create a player for unsupported or unsafe URL %s", (url) => {
        expect(parseExternalVideoUrl(url)).toBeUndefined()
    })
})
