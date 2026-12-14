import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { httpError } from "../../server/utils/httpError"
import { PaymentService } from "../../server/utils/payments/PaymentService"

beforeEach(() => {
    vi.stubGlobal("httpError", httpError)
})

afterEach(() => {
    vi.unstubAllGlobals()
})

describe("normalizePaymentCurrency", () => {
    it("normalizes the configured currency code", () => {
        expect(PaymentService.normalizePaymentCurrency("USD")).toBe("usd")
    })

    it("rejects currency codes that do not use two decimal places", () => {
        expect(() => PaymentService.normalizePaymentCurrency("JPY"))
            .toThrow("must use two decimal places")
    })

    it("rejects malformed currency codes", () => {
        expect(() => PaymentService.normalizePaymentCurrency("US"))
            .toThrow("three-letter currency code")
    })

    it("rejects unsupported currency codes as configuration errors", () => {
        expect(() => PaymentService.normalizePaymentCurrency("zzz"))
            .toThrow("supported currency code")
    })
})
