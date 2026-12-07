export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "developer")

    return await new PaymentManager("stripe")
        .getCheckoutsForUser(auth.id)
})
