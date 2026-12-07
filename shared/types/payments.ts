import type { Record, User } from "./index"

export type CheckoutMode = "payment" | "subscription"
export type CheckoutStatus = "creating" | "open" | "complete" | "expired" | "failed"
export type SubscriptionInterval = "week" | "month" | "year"

export interface CartItem {
    name: string
    price: number
    quantity: number
    currency: string
    subscription?: {
        interval: SubscriptionInterval
    }
}

export interface CreateCheckoutRequest {
    userId: string
    mode: CheckoutMode
    items: CartItem[]
    currency: string
}

export interface Checkout extends Record {
    user: User & string
    provider: string
    providerCheckoutId?: string
    mode: CheckoutMode
    items: CartItem[]
    status: CheckoutStatus
    total: number
    currency: string
    expiresAt?: string
    completedAt?: string
    createdAt: string
    updatedAt: string
}

export interface PaymentEvent extends Record {
    provider: string
    event: {
        id: string
        type: string
        time?: string
    }
    checkout?: Checkout & string
    related?: PaymentResourceReference
    resource?: VerifiedPaymentResource
    receivedAt: string
}

export interface PaymentResourceReference {
    id: string
    type: string
}

export interface CheckoutSession {
    id: string
    url: string
}

export interface CheckoutSessionVerification {
    mode: CheckoutMode
    status: "open" | "complete" | "expired"
    paid: boolean
    url?: string
}

export type CheckoutResumeResult =
    | { status: "redirect", mode: CheckoutMode, url: string }
    | { status: "complete", mode: CheckoutMode, sessionId: string }
    | { status: "expired", mode: CheckoutMode }

export type CheckoutRetryResult = { status: "redirect", mode: CheckoutMode, url: string }

export type VerifiedPaymentResource =
    | {
        type: "checkout_session"
        id: string
        mode: CheckoutMode
        status: CheckoutSessionVerification["status"]
        paid: boolean
        amountTotal: number | null
        currency: string | null
        customerId?: string
        subscriptionId?: string
    }
    | {
        type: "invoice"
        id: string
        status: string | null
        paid: boolean
        amountPaid: number
        currency: string
        customerId?: string
        subscriptionId?: string
        billingReason: string | null
    }
    | {
        type: "subscription"
        id: string
        status: string
        customerId: string
        cancelAtPeriodEnd: boolean
        cancelAt: number | null
        canceledAt: number | null
        currentPeriodEnd?: number
    }

export interface PaymentConfirmation {
    event: PaymentEvent["event"]
    related?: PaymentResourceReference
    resource?: VerifiedPaymentResource
    providerCheckoutId?: string
    checkoutStatus?: "complete" | "expired"
}

export interface PaymentProvider {
    readonly id: string
    createCheckoutSession(checkout: Checkout): Promise<CheckoutSession>
    getCheckoutSession(sessionId: string): Promise<CheckoutSessionVerification>
    confirmTransaction(rawBody: Uint8Array, signature: string): Promise<PaymentConfirmation>
}
