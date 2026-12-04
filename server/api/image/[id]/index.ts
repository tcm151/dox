import type { Image } from "@@/shared/types"

export default defineEventHandler(async (event) => {
    const { id } = event.context.params!

    return await new DatabaseQuery()
        .addSql(`
            SELECT id, user.{id, name, roles}, category, votes, type, tokens, time, url, description, status, visits, score, name
            FROM $media
            WHERE category = "image"
        `)
        .addRecord("media", `media:${id}`)
        .queryOne<Image>()
})