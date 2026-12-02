const requestTimeoutMs = 30_000
const imageIdPattern = /^[\w-]+$/

export async function cleanupUploadedImages(imageIds, accessToken, options) {
    if (imageIds.length === 0) return { deleted: 0, errors: [] }
    if (!accessToken) {
        return {
            deleted: 0,
            errors: [{ imageId: null, message: "No upload session token was available for image cleanup." }],
        }
    }

    let deleted = 0
    const errors = []
    const uniqueIds = [...new Set(imageIds)]
    for (const imageId of uniqueIds) {
        try {
            if (!imageIdPattern.test(imageId)) throw new Error("Invalid uploaded image ID.")
            const response = await fetch(`${options.baseUrl}/api/image/${imageId}/delete`, {
                method: "POST",
                headers: { Authorization: accessToken },
                signal: AbortSignal.timeout(requestTimeoutMs),
            })
            if (!response.ok) throw new Error(`Image cleanup returned HTTP ${response.status}.`)
            deleted += 1
        }
        catch (error) {
            errors.push({
                imageId,
                message: String(error.message || error).slice(0, 180),
            })
        }
    }
    return { deleted, errors }
}
