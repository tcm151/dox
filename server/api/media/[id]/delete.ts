import type { Media } from "@@/shared/types"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const { id } = event.context.params!

    if (!id) {
        throw createError({ statusCode: 400, statusMessage: "Media ID is required." })
    }

    const media = await new DatabaseQuery()
        .addSql(`
            SELECT category
            FROM $media
        `)
        .addRecord("media", `media:${id}`)
        .queryOne<{ category: Media["category"] }>()

    await trashMedia(id, media.category, auth.id)
    return true
})
