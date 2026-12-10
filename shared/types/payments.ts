import type { Record as ForumRecord, User } from "./index"

export type CheckoutMode = "payment" | "subscription"
export type CheckoutStatus = "creating" | "open" | "complete" | "expired" | "failed"
export type CheckoutItemStatus = "pending" | "fulfilled" | "failed" | "canceled"
export type SubscriptionInterval = "week" | "month" | "year"
export type SubscriptionStatus = "pending" | "active" | "overdue" | "canceled"
export type SubscriptionInvoiceStatus = "pending" | "paid" | "failed" | "void"
export type ProductStatus = "draft" | "active" | "archived"
export type PaymentAdjustmentKind = "provider_adjustment" | "voluntary_refund" | "membership_cancellation"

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

export type CheckoutPurchaseHistoryItem = Pick<Checkout, "id" | "user" | "provider" | "mode" | "items" | "status" | "total" | "currency" | "expiresAt" | "completedAt" | "createdAt" | "updatedAt"> & {
    refundStatus?: PaymentAdjustmentStatus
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

export interface TokenStipendBenefit extends Omit<SubscriptionBenefit, "type" | "details"> {
    type: "token_stipend"
    details: {
        tokens: number
        interval: SubscriptionInterval
        reason?: "wallet_capacity"
    }
}

export interface CheckoutResult {
    url?: string
    status: "redirect" | "complete" | "expired"
    mode: CheckoutMode
    sessionId?: string
}

export interface PaymentHistory extends ForumRecord {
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
    | {
        type: "payment_adjustment"
        kind: "refund"
        id: string
        status: "pending" | "succeeded" | "failed" | "canceled"
        amount: number
        currency: string
        operationId?: string
        invoiceId?: string
        providerSessionId?: string
        chargeAmount?: number
        refundedAmount?: number
        fullRefund?: boolean
        reason?: string
        failureReason?: string
    }
    | {
        type: "payment_adjustment"
        kind: "dispute"
        id: string
        status: "open" | "closed"
        amount: number
        currency: string
        invoiceId?: string
        providerSessionId?: string
        reason?: string
    }

export type PaymentAdjustmentResource = Extract<PaymentResource, { type: "payment_adjustment" }>

export type PaymentAction =
    | { type: "invoice.updated" }
    | { type: "subscription.changed" }
    | { type: "subscription.ended", occurredAt: Date }
    | { type: "payment.adjustment" }

export interface PaymentEvent extends ForumRecord {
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

export type PaymentAdjustmentStatus = "pending" | "completed" | "failed" | "canceled" | "review" | "debited" | "resolved"
export type PaymentAdjustmentReason = "insufficient_balance" | "partial_refund" | "dispute" | "provider_conflict"
export type PaymentAdjustmentResolution = "automatic_debit" | "automatic_no_debit" | "admin_debit" | "admin_no_debit" | "admin_provider_succeeded" | "admin_provider_not_succeeded" | "admin_no_action"

export interface PaymentAdjustment extends ForumRecord {
    kind: PaymentAdjustmentKind
    target: (Checkout & string) | (SubscriptionInvoice & string) | (Subscription & string)
    events: Array<PaymentEvent & string>
    providerResourceId?: string
    cancelAtPeriodEnd?: boolean
    status: PaymentAdjustmentStatus
    reason?: PaymentAdjustmentReason
    resolution?: PaymentAdjustmentResolution
    resolvedBy?: User & string
    resolvedAt?: string
    debitAppliedAt?: string
    createdAt: string
    updatedAt?: string
}

export interface PaymentAdjustmentActionReview {
    id: string
    kind: Exclude<PaymentAdjustmentKind, "provider_adjustment">
    status: PaymentAdjustmentStatus
    target: string
    targetType: "checkout" | "subscriptionInvoice" | "subscription"
    owner: { id: string, name: string, tokens: number }
    amount: number
    currency: string
    reservedTokens: number
    reason?: PaymentAdjustmentReason
    providerResourceId?: string
    cancelAtPeriodEnd?: boolean
    createdAt: string
    updatedAt?: string
}

export type PaymentOperationResolution = "provider_succeeded" | "provider_failed" | "provider_canceled" | "no_action"

export type PaymentOperationRecovery =
    | {
        id: string
        kind: "voluntary_refund"
        targetType: "checkout" | "subscriptionInvoice"
        owner: { name: string, tokens: number }
        amount: number
        currency: string
        tokenAmount: number
        tokensReserved: boolean
        providerPaymentId?: string
        providerResourceId?: string
        reason?: PaymentAdjustmentReason
    }
    | {
        id: string
        kind: "membership_cancellation"
        targetType: "subscription"
        owner: { name: string }
        providerSubscriptionId?: string
        providerResourceId?: string
        cancelAtPeriodEnd?: boolean
        linkedRefundStatus?: PaymentAdjustmentStatus
        reason?: PaymentAdjustmentReason
    }

export interface PaymentAdjustmentReview {
    id: string
    targetType: "checkout" | "subscriptionInvoice"
    owner: { name: string, tokens: number }
    kind: PaymentAdjustmentResource["kind"]
    amount: number
    currency: string
    creditedTokens: number
    reason?: PaymentAdjustmentReason
}

export interface PaymentConfirmation {
    event: PaymentEvent["event"]
    action?: PaymentAction
    related?: PaymentReference
    resource?: PaymentResource
    providerSessionId?: string
    status?: "complete" | "expired"
}

export interface PaymentRefundRequest {
    operationId: string
    amount: number
    currency: string
    providerSessionId?: string
    providerInvoiceId?: string
    providerResourceId?: string
}

export interface PaymentRefundResult {
    providerResourceId?: string
    status: "pending" | "succeeded" | "failed" | "canceled"
    failureReason?: string
}

export interface PaymentCancellationRequest {
    operationId: string
    providerSubscriptionId: string
    cancelAtPeriodEnd: boolean
}

export interface PaymentCancellationResult {
    providerSubscriptionId: string
    cancelAtPeriodEnd: boolean
}

export type PaymentOperationFailure = "definitive" | "uncertain"

export class PaymentOperationError extends Error {
    constructor(message: string, readonly outcome: PaymentOperationFailure) {
        super(message)
        this.name = "PaymentOperationError"
    }
}

export interface PaymentProvider {
    readonly id: string
    canRetryPaymentOperation(createdAt: string): boolean
    startPayment(checkout: Checkout): Promise<PaymentSession>
    getPaymentSession(sessionId: string): Promise<VerifiedPaymentSession>
    reconcileRefund(request: PaymentRefundRequest): Promise<PaymentRefundResult | undefined>
    refundPayment(request: PaymentRefundRequest): Promise<PaymentRefundResult>
    cancelSubscription(request: PaymentCancellationRequest): Promise<PaymentCancellationResult>
    confirmPayment(rawBody: Uint8Array, signature: string): Promise<PaymentConfirmation>
}
