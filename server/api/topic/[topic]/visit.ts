import { ContentManager } from "@@/server/utils/repos/ContentManager"

export default defineEventHandler(async (event) => {
    const id = requireParameter(event, "topic")

    return await ContentManager.visit(`topic:${id}`)
})