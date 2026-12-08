import type { MembershipOffer, ProductCatalog } from "@@/shared/types/payments"
import { PaymentService } from "@@/server/utils/payments/PaymentService"
import { SubscriptionPurchaseWorkflow } from "@@/server/utils/payments/SubscriptionPurchaseWorkflow"

export default defineEventHandler(async () => {
    const catalog: ProductCatalog<MembershipOffer> = {
        currency: PaymentService.getPaymentCurrency(),
        offers: await SubscriptionPurchaseWorkflow.getMembershipOffers(),
    }

    return catalog
})
