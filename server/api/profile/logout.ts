import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const body = await readBody<{ clear: boolean }>(event)

    new RequestValidator("Logout", body)
        .keys(body, ["clear"])
        .boolean(body.clear, "clear")
        .confirm()

    await invalidateSession(event, body.clear)
})