import { ENV } from "./environment"

export function getPaymentNow(testClock?: string): Date {
    if (!testClock || !ENV.isDevelopment()) return new Date()

    const timestamp = Date.parse(testClock)
    if (!Number.isFinite(timestamp)) {
        throw new Error("NUXT_PUBLIC_PAYMENT_TEST_CLOCK must be a valid ISO-8601 date-time.")
    }

    return new Date(timestamp)
}
