import type { NitroRuntimeConfig } from "nitropack/types"
import type { Record as ForumRecord, User } from "./index"

export type CheckoutMode = "payment" | "subscription"
export type CheckoutStatus = "creating" | "open" | "complete" | "expired" | "failed"
export type CheckoutItemStatus = "pending" | "fulfilled" | "failed"
export type SubscriptionInterval = "week" | "month" | "year"
export type SubscriptionStatus = "pending" | "active" | "overdue" | "canceled"
export type SubscriptionInvoiceStatus = "pending" | "paid" | "failed" | "void"
export type ProductStatus = "draft" | "active" | "archived"

export type PaymentProviderConfig = Pick<NitroRuntimeConfig, "payments" | "stripe" | "public">

export interface Product extends ForumRecord {
    type: string
    status: ProductStatus
    key: string
    version: number
    name: string
    price: number
    billing: {
        mode: CheckoutMode
        interval?: SubscriptionInterval
    }
    fulfillment: Record<string, unknown>
    createdAt: string
}

export interface ProductDraftInput {
    type: string
    key: string
    name: string
    price: number
    billing: Product["billing"]
    fulfillment: Record<string, unknown>
}

export interface ProductOffer<T extends Record<string, unknown>> extends Product {
    fulfillment: T
}

export type TokenPackageOffer = ProductOffer<{ tokens: number }>
export type MembershipOffer = ProductOffer<{ tier: string }>

export interface ProductCatalog<TOffer extends Product = Product> {
    currency: string
    offers: TOffer[]
}

export interface CartItem {
    product: string
    quantity: number
}

export interface CartCheckoutRequest {
    items: CartItem[]
}

export interface CheckoutItem {
    status?: CheckoutItemStatus
    name: string
    price: number
    quantity: number
    product?: string
    type?: string
    fulfillment?: Record<string, unknown>
    subscription?: {
        interval: SubscriptionInterval
    }
}

export interface CreateProductCheckoutRequest {
    userId: string
    items: CheckoutItem[]
    currency: string
}

export interface CreateSubscriptionCheckoutRequest {
    userId: string
    item: CheckoutItem & { product: string }
    currency: string
}

export interface Checkout extends ForumRecord {
    user: User & string
    provider: {
        id: string
        sessionId?: string
        subscriptionId?: string
    }
    reservation?: Product & string
    mode: CheckoutMode
    items: CheckoutItem[]
    status: CheckoutStatus
    total: number
    currency: string
    expiresAt?: string
    completedAt?: string
    createdAt: string
    updatedAt?: string
}

export interface Subscription extends ForumRecord {
    checkout: Checkout & string
    status: SubscriptionStatus
    startsAt?: string
    expiresAt?: string
    cancelAtExpiry: boolean
    canceledAt?: string
    createdAt: string
    updatedAt?: string
}

export interface SubscriptionInvoice extends ForumRecord {
    subscription: Subscription & string
    provider: {
        invoiceId: string
    }
    status: SubscriptionInvoiceStatus
    amount: number
    currency: string
    periodStart?: string
    periodEnd?: string
    paidAt?: string
    createdAt: string
    updatedAt?: string
}

export interface SubscriptionBenefit extends ForumRecord {
    invoice: SubscriptionInvoice & string
    type: string
    status: "pending" | "applied" | "skipped" | "failed"
    details: Record<string, unknown>
    createdAt: string
    updatedAt?: string
}

export interface CheckoutResult {
    url?: string
    status: "redirect" | "complete" | "expired"
    mode: CheckoutMode
    sessionId?: string
}

export interface PurchaseHistory extends ForumRecord {
    actor?: User & string
    target: string
    order?: number
    action: string
    details: object
    time: string
}

export interface PaymentReference {
    id: string
    type: string
}

export interface PaymentSession {
    id: string
    url: string
}

export interface VerifiedPaymentSession {
    mode: CheckoutMode
    status: "open" | "complete" | "expired"
    paid: boolean
    url?: string
}

export type PaymentResource =
    | {
        type: "checkout_session"
        id: string
        mode: CheckoutMode
        status: VerifiedPaymentSession["status"]
        paid: boolean
        amountTotal: number | null
        currency: string | null
        checkoutId?: string
        customerId?: string
        subscriptionId?: string
    }
    | {
        type: "invoice"
        id: string
        status: SubscriptionInvoiceStatus
        amount: number
        currency: string
        checkoutId?: string
        customerId?: string
        subscriptionId?: string
        periodStart: Date
        periodEnd: Date
        paidAt?: Date
    }
    | {
        type: "subscription"
        id: string
        checkoutId?: string
        customerId?: string
        cancelAtPeriodEnd: boolean
    }

export type PaymentAction =
    | { type: "invoice.updated" }
    | { type: "subscription.changed" }
    | { type: "subscription.ended", occurredAt: Date }

export interface PaymentEvent extends ForumRecord {
    provider: string
    event: {
        id: string
        type: string
        time?: string
    }
    checkout?: Checkout & string
    related?: PaymentReference
    resource?: PaymentResource
    receivedAt: string
}

export interface PaymentConfirmation {
    event: PaymentEvent["event"]
    action?: PaymentAction
    related?: PaymentReference
    resource?: PaymentResource
    providerSessionId?: string
    status?: "complete" | "expired"
}

export interface PaymentProvider {
    readonly id: string
    startPayment(checkout: Checkout): Promise<PaymentSession>
    getPaymentSession(sessionId: string): Promise<VerifiedPaymentSession>
    confirmPayment(rawBody: Uint8Array, signature: string): Promise<PaymentConfirmation>
}

export interface PaymentProviderConstructor<TConfig> {
    new(config: TConfig): PaymentProvider
}
