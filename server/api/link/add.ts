import type { CreateLinkRequest } from "@@/shared/types/requests"
import { Validator } from "@@/shared/utils/Validator"
import { LinkManager } from "@@/server/utils/repos/LinkManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const link = await readBody<CreateLinkRequest>(event)
    
    new Validator("Link")
        .string(link.title, "title", { minLength: 4, maxLength: 128 })
        .optional(link.description, (v, description) => v.string(description, "description", { maxLength: 256 }))
        .url(link.url, "url", { maxLength: 2048 })
        .array(link.topics, "topics", (v, t) => {
            v.string(t)
            v.regex(t, /^topic:[\w-]+$/)
        })
        .notEmpty(link.topics, "topics")
        .optional(link.tags, (v, tags) => {
            v.array(tags, "tags", (v, t) => {
                v.string(t)
                v.in(t, ["nsfw", "spoiler"])
            })
        })
        .confirm()

    return await LinkManager.create(auth, link)
})