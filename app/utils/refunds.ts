import { getPaymentNow } from "../../shared/utils/paymentClock"

const refundWindowMs = 48 * 60 * 60 * 1000

export function isWithinRefundWindow(paidAt?: string, testClock?: string) {
    if (!paidAt) return false
    const paidAtTime = Date.parse(paidAt)
    const age = getPaymentNow(testClock).getTime() - paidAtTime
    return Number.isFinite(paidAtTime) && age >= 0 && age <= refundWindowMs
}
