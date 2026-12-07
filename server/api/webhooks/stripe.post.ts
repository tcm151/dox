export default defineEventHandler(async (event) => {
    const rawBody = await readRawBody(event, false)
    if (!rawBody || rawBody.length === 0) {
        throw createError({
            statusCode: 400,
            statusMessage: "Stripe webhook body is missing.",
        })
    }

    const signature = getHeader(event, "stripe-signature")
    if (!signature) {
        throw createError({
            statusCode: 400,
            statusMessage: "Stripe webhook signature is missing.",
        })
    }

    const paymentService = PaymentService.createPayment(event)
    const webhook = await paymentService.confirmTransaction(rawBody, signature)

    return {
        received: true,
        eventId: webhook.confirmation.event.id,
        eventType: webhook.confirmation.event.type,
        duplicate: webhook.duplicate,
    }
})
