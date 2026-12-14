import type { PaymentHistory } from "@@/shared/types/payments"

export class PaymentHistoryManager {
    static async list(): Promise<PaymentHistory[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, actor.{id, name, roles}, target, order, action, details, time
                FROM paymentHistory
                ORDER BY time DESC;
            `)
            .queryAll<PaymentHistory>()
    }
}
