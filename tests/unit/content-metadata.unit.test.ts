import { describe, expect, it } from "vitest"
import { createContentSeoMetadata, type ContentMetadataSource } from "../../app/utils/contentMetadata"
import { getSitePreviewImage } from "../../app/utils/siteMetadata"

const options = {
    baseUrl: "https://forum.example.test",
    origin: "http://localhost:3000",
    path: "/post/example",
    siteTitle: "Example Forum",
}

function content(id: string, values: Partial<ContentMetadataSource> = {}): ContentMetadataSource {
    return {
        id,
        user: { id: "user:alice", name: "Alice", roles: [] },
        ...values,
    }
}

describe("content SEO metadata", () => {
    it("uses Markdown text and absolute attachment URLs for posts", () => {
        const metadata = createContentSeoMetadata(content("post:example", {
            title: "Post title",
            content: "**Plain text** with a [link](https://example.test).",
            images: [{ url: "/api/media/cover", description: "Cover image" }],
        }), options)

        expect(metadata).toMatchObject({
            title: "Post title",
            description: "Plain text with a link.",
            author: "Alice",
            canonicalUrl: "https://forum.example.test/post/example",
            imageUrl: "https://forum.example.test/api/media/cover",
            imageAlt: "Cover image",
            twitterCard: "summary_large_image",
        })
    })

    it("uses Link preview fallbacks and removes query data from destination URLs", () => {
        const metadata = createContentSeoMetadata(content("link:example", {
            url: "https://destination.example/article?sessionToken=private#section",
            preview: { imageUrl: "https://cdn.example.test/cover.jpg" },
        }), { ...options, path: "/link/example?sessionToken=private" })

        expect(metadata.title).toBe("Link on Example Forum")
        expect(metadata.description).toBe("https://destination.example/article")
        expect(metadata.imageUrl).toBe("https://cdn.example.test/cover.jpg")
        expect(metadata.canonicalUrl).toBe("https://forum.example.test/link/example")
        expect(metadata.canonicalUrl).not.toContain("sessionToken")
    })

    it("uses an author-based title and plain-text body for threads", () => {
        const metadata = createContentSeoMetadata(content("thread:example", {
            content: "A useful **thread** body.",
        }), { ...options, path: "/thread/example" })

        expect(metadata.title).toBe("Thread by Alice")
        expect(metadata.description).toBe("A useful thread body.")
    })

    it("falls back to the title for empty Gallery and Recording descriptions", () => {
        const gallery = createContentSeoMetadata(content("gallery:example", {
            title: "Gallery title",
            description: " ",
        }), { ...options, path: "/gallery/example" })
        const recording = createContentSeoMetadata(content("recording:example", {
            title: "Recording title",
            description: "",
        }), { ...options, path: "/recording/example" })

        expect(gallery.description).toBe("Gallery title")
        expect(recording.description).toBe("Recording title")
    })

    it("uses only public excerpts and omits images for access-controlled content", () => {
        const metadata = createContentSeoMetadata(content("post:restricted", {
            title: "Restricted post",
            content: "Private member-only body.",
            images: [{ url: "/api/media/private" }],
            access: {
                tier: { name: "Member", level: 1 },
                publicExcerpt: "Public preview.",
            },
        }), { ...options, path: "/post/restricted" })

        expect(metadata.description).toBe("Public preview.")
        expect(metadata.description).not.toContain("Private")
        expect(metadata.imageUrl).toBeUndefined()
        expect(metadata.twitterCard).toBe("summary")
    })

    it("bounds descriptions and rejects insecure remote preview images", () => {
        const description = "A".repeat(300)
        const metadata = createContentSeoMetadata(content("link:bounded", {
            title: "Bounded Link",
            description,
            preview: { imageUrl: "http://outside.example/image.jpg" },
        }), { ...options, path: "/link/bounded" })

        expect(metadata.description).toHaveLength(256)
        expect(metadata.imageUrl).toBeUndefined()
        expect(metadata.twitterCard).toBe("summary")
    })
})

describe("site preview images", () => {
    const publicUrl = new URL("https://forum.example.test:8443/about")

    it("uses the bundled image on the site's HTTPS origin when no image is configured", () => {
        expect(getSitePreviewImage("", publicUrl)).toBe("https://forum.example.test:8443/images/site-share-card.png")
        expect(getSitePreviewImage("", new URL("http://localhost:3000"))).toBeUndefined()
    })

    it("uses a configured HTTPS image instead of the bundled one", () => {
        const customImage = "https://cdn.example.test/community.png"
        expect(getSitePreviewImage(customImage, publicUrl)).toBe(customImage)
    })

    it.each(["none", "https://cdn.example.test/community.png?token=private"])(
        "keeps the preview text-only for %s",
        setting => expect(getSitePreviewImage(setting, publicUrl)).toBeUndefined(),
    )
})
