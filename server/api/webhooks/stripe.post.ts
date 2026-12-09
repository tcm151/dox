import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { ProductPurchaseWorkflow } from "@@/server/utils/payments/ProductPurchaseWorkflow"
import { SubscriptionService } from "@@/server/utils/payments/SubscriptionService"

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
    const paymentService = new PaymentService(config)
    const webhook = await paymentService.confirmPayment(rawBody, signature)

    await new SubscriptionService(config)
        .processConfirmation(webhook.confirmation, webhook.checkout)

    if (webhook.confirmation.status === "complete" && webhook.checkout?.mode === "payment") {
        await new ProductPurchaseWorkflow(config)
            .fulfillCheckout(webhook.checkout)
    }

    return {
        received: true,
        eventId: webhook.confirmation.event.id,
        eventType: webhook.confirmation.event.type,
        duplicate: webhook.duplicate,
    }
})
