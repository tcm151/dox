export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = event.context.params!.id!

    return await FeedManager.get(auth.id, id)
})
