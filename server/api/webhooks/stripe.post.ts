import { PaymentService } from "@@/server/utils/payments/PaymentService"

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

    const config = useRuntimeConfig(event)
    const paymentService = PaymentService.fromRuntimeConfig(config)
    const webhook = await paymentService.processWebhook(rawBody, signature)

    return {
        received: true,
        eventId: webhook.confirmation.event.id,
        eventType: webhook.confirmation.event.type,
        duplicate: webhook.duplicate,
    }
})
