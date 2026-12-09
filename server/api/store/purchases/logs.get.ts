import type { PurchaseHistory } from "@@/shared/types/payments"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    requireRole(auth, "admin")

    return await new DatabaseQuery()
        .addSql(`
            SELECT id, actor.{id, name, roles}, target, order, action, details, time
            FROM purchaseHistory
            ORDER BY time DESC;
        `)
        .queryAll<PurchaseHistory>()
})
