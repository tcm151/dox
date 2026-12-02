export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const id = event.context.params!.id!

    return await FeedManager.delete(auth.id, id)
})
