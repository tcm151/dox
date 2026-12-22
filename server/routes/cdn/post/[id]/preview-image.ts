import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { setResponseHeader } from "h3"
import { MediaManager } from "@@/server/utils/repos/MediaManager"

export default defineEventHandler(async (event) => {
    const id = requireParameter(event, "id")
    setResponseHeader(event, "Cache-Control", "private, no-store")

    const [image] = await MediaManager.getPostPreviewImages([`post:${id}`])
    if (!image) throw httpError(404, "Preview image not found.")
    const imageId = extractId(image.imageId)
    if (!imageId) throw new Error(`Invalid media ID for preview image: ${image.imageId}`)

    const config = useRuntimeConfig()
    try {
        const bytes = await readFile(join(config.data.path, "image", `${imageId}.${image.type}`))
        setResponseHeader(event, "Content-Type", `image/${image.type}`)
        return bytes
    }
    catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") {
            throw httpError(404, "Preview image not found.")
        }
        throw error
    }
})
