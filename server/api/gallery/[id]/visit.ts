import { ContentManager } from "@@/server/utils/repos/ContentManager"

export default defineEventHandler(async (event) => {
    const id = requireParameter(event, "id")

    return await ContentManager.visit(`gallery:${id}`)
})