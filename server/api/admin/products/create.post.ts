import type { ProductDraftInput } from "@@/shared/types/requests"
import { ProductManager } from "@@/server/utils/payments/ProductManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    const product = await readBody<ProductDraftInput>(event)
    return await ProductManager.createDraft(product)
})
