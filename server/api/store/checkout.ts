import { getMethod } from "h3"
import type { CartCheckoutRequest } from "@@/shared/types/payments"
import { tokenBalanceLimit } from "@@/shared/utils/tokens"
import { Validator } from "@@/shared/utils/Validator"
import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { ProductPurchaseWorkflow } from "@@/server/utils/payments/ProductPurchaseWorkflow"

export default defineEventHandler(async (event) => {
    if (getMethod(event) !== "POST") {
        throw createError({ statusCode: 405, statusMessage: "Method not allowed." })
    }

    const user = await authenticateRequest(event)
    requireTrait(user, "confirmed")
    await SettingsManager.canPurchaseTokens()

    const body = await readBody<CartCheckoutRequest>(event)

    new Validator("TokenPurchase")
        .object(body, "body", (v, purchase) => {
            v.keys(purchase, ["items"])
            v.array(purchase.items, "items", (v, item) => {
                v.object(item, "", (v, line) => {
                    const checkoutItem = line as Record<string, unknown>
                    v.keys(checkoutItem, ["product", "quantity"])
                    v.recordId(checkoutItem.product, "product", "product")
                    v.integer(checkoutItem.quantity, "quantity", { min: 1, max: tokenBalanceLimit })
                })
            }, { minLength: 1, maxLength: 4 })
        })
        .confirm()

    const config = useRuntimeConfig(event)
    const request = await new ProductPurchaseWorkflow(config.payments.currency)
        .prepareCheckout(user.id, body.items)

    return await PaymentService.fromRuntimeConfig(config)
        .createProductCheckout(request)
})
