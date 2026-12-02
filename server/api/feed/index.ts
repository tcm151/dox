export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    return await FeedManager.list(auth.id)
})
