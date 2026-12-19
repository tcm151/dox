import { getMethod } from "h3"
import type { CartCheckoutRequest } from "@@/shared/types/requests"
import { tokenBalanceLimit } from "@@/shared/utils/tokens"
import { integerRule, objectRule, recordIdRule } from "@@/shared/utils/Validator"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"
import { PaymentService } from "@@/server/utils/payments/PaymentService"

export default defineEventHandler(async (event) => {
    if (getMethod(event) !== "POST") {
        throw httpError(405, "Method not allowed.")
    }

    const user = await authenticateRequest(event)
    requireTrait(user, "confirmed")
    await SettingsManager.canPurchaseTokens()

    const body = await readBody<CartCheckoutRequest>(event)

    new RequestValidator("TokenPurchase", body)
        .keys(body, ["items"])
        .array(body.items, "items", { minLength: 1, maxLength: 4 })
        .each(body.items, "items", objectRule({
            product: recordIdRule("product"),
            quantity: integerRule({ min: 1, max: tokenBalanceLimit }),
        }))
        .confirm()

    const config = useRuntimeConfig(event)
    return await PaymentService.fromCheckoutRuntimeConfig(config)
        .createTokenCheckout(user.id, body.items)
})
