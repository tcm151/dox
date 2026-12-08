import { afterEach, describe, expect, it, vi } from "vitest"
import { PaymentService } from "../../server/utils/payments/PaymentService"

afterEach(() => {
    vi.unstubAllGlobals()
})

describe("getPaymentCurrency", () => {
    it("normalizes the configured currency code", () => {
        vi.stubGlobal("useRuntimeConfig", () => ({ payments: { currency: "USD" } }))

        expect(PaymentService.getPaymentCurrency()).toBe("usd")
    })

    it("rejects currency codes that do not use two decimal places", () => {
        vi.stubGlobal("useRuntimeConfig", () => ({ payments: { currency: "JPY" } }))

        expect(() => PaymentService.getPaymentCurrency()).toThrow("must use two decimal places")
    })

    it("rejects malformed currency codes", () => {
        vi.stubGlobal("useRuntimeConfig", () => ({ payments: { currency: "US" } }))

        expect(() => PaymentService.getPaymentCurrency()).toThrow("three-letter currency code")
    })
})
