import type { Image } from "@@/shared/types"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = requireParameter(event, "id")

    if (!id) {
        throw createError({
            status: 400,
            statusText: "Image ID is required.",
        })
    }

    await trashImage(id, auth.id)
    return true
})