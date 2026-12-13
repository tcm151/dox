const refundWindowMs = 48 * 60 * 60 * 1000

export function isWithinRefundWindow(paidAt?: string) {
    if (!paidAt) return false
    const paidAtTime = Date.parse(paidAt)
    const age = Date.now() - paidAtTime
    return Number.isFinite(paidAtTime) && age >= 0 && age <= refundWindowMs
}
