import { describe, expect, it } from "vitest"
import type { AppSettings } from "../../shared/types"
import { expectStatus, fetch, grabExampleServer, grabUser } from "../utils/test-server"
import { test as testWithSettings } from "../utils/vitest-fixtures"

const member = (await grabExampleServer("default")).users.sampleUser03
const admin = await grabUser("admin")

describe("payments and subscriptions", () => {
    it("rejects unauthenticated requests", async () => {
        const anonymousResponse = await fetch("/api/developer/payments/checkout", { method: "POST" })
        expectStatus(anonymousResponse, 401)
    })

    testWithSettings("persists and validates the checkout feature setting", async ({ appSettings }) => {
        const original = appSettings.original
        expect(original.payments.checkout.enabled).toBe(false)

        const invalidSettings = {
            ...original,
            payments: {
                ...original.payments,
                checkout: { enabled: "true" },
            },
        }
        expectStatus(await admin.fetchRaw("/api/admin/settings/default/update", {
            method: "POST",
            body: invalidSettings,
        }), 400)
        expect(await admin.fetch("/api/settings/default")).toEqual(original)

        const updatedSettings = {
            ...original,
            payments: {
                ...original.payments,
                checkout: { enabled: true },
            },
        }
        expectStatus(await appSettings.update(updatedSettings), 200)
        const savedSettings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(savedSettings.payments.checkout.enabled).toBe(true)
    })

    it("rejects non-developer requests", async () => {
        const memberResponse = await member.fetchRaw("/api/developer/payments/checkout", { method: "POST" })
        expectStatus(memberResponse, 403)
    })

    it("lists sandbox checkouts only for developers", async () => {
        const anonymousResponse = await fetch("/api/developer/payments/checkout", { method: "GET" })
        expectStatus(anonymousResponse, 401)

        const memberResponse = await member.fetchRaw("/api/developer/payments/checkout", { method: "GET" })
        expectStatus(memberResponse, 403)

        const developerResponse = await admin.fetchRaw("/api/developer/payments/checkout", { method: "GET" })
        expectStatus(developerResponse, 200)
        expect(Array.isArray(developerResponse._data)).toBe(true)
    })

    it.each([
        ["missing mode", {}],
        ["unsupported mode", { mode: "live" }],
        ["client-supplied price", { mode: "payment", price: 100 }],
    ])("rejects invalid checkout input: %s", async (_description, body) => {
        const response = await admin.fetchRaw("/api/developer/payments/checkout", {
            method: "POST",
            body,
        })
        expectStatus(response, 400)
    })

    it.each(["resume", "retry"])("rejects %s requests that do not identify a checkout record", async (action) => {
        const response = await admin.fetchRaw(`/api/developer/payments/checkout/${action}`, {
            method: "POST",
            body: { checkoutId: "user:not-a-checkout" },
        })
        expectStatus(response, 400)
    })

    it("rejects webhook requests without a Stripe signature", async () => {
        const response = await fetch("/api/webhooks/stripe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
        })
        expectStatus(response, 400)
    })
})
