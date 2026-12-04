import type { Image } from "@@/shared/types"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const { id } = event.context.params!

    if (!id) {
        throw createError({
            status: 400,
            statusText: "Image ID is required.",
        })
    }

    await trashImage(id, auth.id)
    return true
})