import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { PaymentAdjustmentService } from "@@/server/utils/payments/PaymentAdjustmentService"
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

    const subscriptionService = new SubscriptionService(config)
    await subscriptionService.processConfirmation(webhook.confirmation, webhook.checkout)

    const adjustmentService = new PaymentAdjustmentService(config)
    const operationHandled = await adjustmentService.processRefundConfirmation(webhook.confirmation)
    if (!operationHandled) {
        await adjustmentService.processProviderConfirmation(webhook.confirmation, webhook.checkout)
    }

    if (webhook.confirmation.resource?.type === "invoice") {
        await adjustmentService.reconcileProviderInvoice(webhook.confirmation.resource.id)
    }

    if (webhook.confirmation.status === "complete" && webhook.checkout?.mode === "payment") {
        await adjustmentService.reconcileProviderCheckout(webhook.checkout)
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
