import type { ProductDraftInput } from "@@/shared/types/payments"
import { ProductManager } from "@@/server/utils/payments/ProductManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const { id } = event.context.params!
    const productId = `product:${id}`
    const product = await readBody<ProductDraftInput>(event)
    return await ProductManager.updateDraft(productId, product)
})
