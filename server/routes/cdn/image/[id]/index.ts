import fs from "node:fs"
import type { Image } from "@@/shared/types"
import { authenticateOptionalRequest } from "@@/server/utils/auth"
import { PublicationAccessManager } from "@@/server/utils/repos/PublicationAccessManager"


export default defineEventHandler(async (event) => {
    const id = requireParameter(event, "id")

    const config = useRuntimeConfig()
    const viewer = await authenticateOptionalRequest(event, { allowCookie: true })
    await PublicationAccessManager.requireMediaAccess(event, `media:${id}`, viewer)

    try {
        const image = await new DatabaseQuery()
            .addSql(`
                SELECT type
                FROM $media
                WHERE category = "image"
            `)
            .addRecord("media", `media:${id}`)
            .queryOne<Pick<Image, "type">>()

        return fs.readFileSync(`${config.data.path}/image/${id}.${image.type}`)
    }
    catch (error: any) {
        throw createError({
            status: 404,
            statusText: `Unable to find image:${id}.`,
            message: error.message,
            stack: error.stack,
        })
    }
})