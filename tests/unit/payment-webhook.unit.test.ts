import Stripe from "stripe"
import { type H3Event } from "h3"
import { describe, expect, it, onTestFinished, vi } from "vitest"
import { StripePaymentProvider } from "../../server/utils/payments/StripePaymentProvider"

const apiKey = "sk_test_webhook_verification"
const webhookSecret = "whsec_sandbox_test"
const stripe = new Stripe(apiKey)

function makeProvider(secretKey: string, webhookSecret: string) {
    const runtimeConfig = {
        stripe: { secretKey, webhookSecret },
        public: { baseUrl: "" },
    }
    const event = { context: { runtimeConfig } } as H3Event

    vi.stubGlobal("useRuntimeConfig", (event: H3Event) => event.context.runtimeConfig)
    onTestFinished(() => vi.unstubAllGlobals())

    return new StripePaymentProvider(event)
}

describe("Stripe webhook signature verification", () => {
    it("verifies the exact raw payload and returns event identity", async () => {
        const rawBody = Buffer.from(`{
  "id": "evt_test_webhook",
  "object": "v2.core.event",
  "type": "v1.account.application.authorized",
  "created": "2026-12-06T12:00:00.000Z",
  "livemode": false
}`)
        const signature = stripe.webhooks.generateTestHeaderString({
            payload: rawBody.toString("utf8"),
            secret: webhookSecret,
        })
        const provider = makeProvider(apiKey, webhookSecret)

        await expect(provider.confirmPayment(rawBody, signature)).resolves.toEqual({
            event: {
                id: "evt_test_webhook",
                type: "v1.account.application.authorized",
                time: "2026-12-06T12:00:00.000Z",
            },
        })
    })

    it("rejects a signature created with a different secret", async () => {
        const rawBody = Buffer.from('{"id":"evt_test_webhook","object":"v2.core.event","type":"v1.checkout.session.completed","created":"2026-12-06T12:00:00.000Z","livemode":false,"related_object":{"id":"cs_test_session","type":"checkout.session","url":"/v1/checkout/sessions/cs_test_session"}}')
        const signature = stripe.webhooks.generateTestHeaderString({
            payload: rawBody.toString("utf8"),
            secret: "whsec_wrong_secret",
        })
        const provider = makeProvider(apiKey, webhookSecret)

        await expect(provider.confirmPayment(rawBody, signature))
            .rejects.toThrow("Invalid Stripe webhook signature or body")
    })

    it("rejects signed snapshot events with a client error", async () => {
        const rawBody = Buffer.from('{"id":"evt_test_webhook","object":"event","type":"checkout.session.completed","data":{"object":{}}}')
        const signature = stripe.webhooks.generateTestHeaderString({
            payload: rawBody.toString("utf8"),
            secret: webhookSecret,
        })
        const provider = makeProvider(apiKey, webhookSecret)

        await expect(provider.confirmPayment(rawBody, signature))
            .rejects.toThrow("Expected a Stripe thin event notification")
    })
})
