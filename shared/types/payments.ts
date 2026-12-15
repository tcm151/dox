import type { Record as SurrealRecord, SubscriptionTier, User } from "./index"

export type SubscriptionInterval = NonNullable<CheckoutItem["subscription"]>["interval"]

export type ProductFulfillment = Record<string, unknown> & {
    tier?: string
}

export interface Product extends SurrealRecord {
    type: string
    status: "draft" | "active" | "archived"
    key: string
    version: number
    name: string
    price: number
    billing: {
        mode: Checkout["mode"]
        interval?: SubscriptionInterval
    }
    fulfillment: ProductFulfillment
    createdAt: string
}

export interface ProductOffer<T extends Record<string, unknown>> extends Product {
    fulfillment: T
}

export type TokenPackage = ProductOffer<{ tokens: number }>
export type Membership = ProductOffer<{ tier: string }>

export interface CheckoutItem {
    type?: string
    status?: "pending" | "fulfilled" | "failed" | "canceled"
    name: string
    price: number
    quantity: number
    product?: string
    fulfillment?: Record<string, unknown>
    subscription?: {
        interval: "week" | "month" | "year"
    }
}

export interface Checkout extends SurrealRecord {
    user: User & string
    provider: {
        sessionId?: string
        subscriptionId?: string
    }
    reservation?: "membership"
    mode: "payment" | "subscription"
    items: CheckoutItem[]
    status: "creating" | "open" | "complete" | "expired" | "failed"
    total: number
    currency: string
    expiresAt?: string
    completedAt?: string
    createdAt: string
    updatedAt?: string
    adjustments?: Array<PaymentAdjustment & string>
    history?: Array<PaymentHistory & string>
}

export interface Subscription extends SurrealRecord {
    checkout: Checkout & string
    status: "pending" | "active" | "overdue" | "canceled"
    startsAt?: string
    expiresAt?: string
    cancelAtExpiry: boolean
    canceledAt?: string
    createdAt: string
    updatedAt?: string
    invoices?: Array<SubscriptionInvoice & string>
    adjustments?: Array<PaymentAdjustment & string>
}

export interface SubscriptionInvoice extends SurrealRecord {
    subscription: Subscription & string
    provider: {
        invoiceId: string
    }
    status: "pending" | "paid" | "failed" | "void"
    amount: number
    currency: string
    periodStart?: string
    periodEnd?: string
    paidAt?: string
    createdAt: string
    updatedAt?: string
    benefits?: Array<SubscriptionBenefit & string>
    adjustments?: Array<PaymentAdjustment & string>
    cancellations?: Array<PaymentAdjustment & string>
}

export interface SubscriptionBenefit extends SurrealRecord {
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
        reason?: "wallet_capacity" | "token_use_disabled"
    }
}

export interface PaymentHistory extends SurrealRecord {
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
    mode: Checkout["mode"]
    status: "open" | "complete" | "expired"
    paid: boolean
    url?: string
}

export interface ProviderCheckoutSnapshot {
    id: string
    mode: Checkout["mode"]
    status: VerifiedPaymentSession["status"]
    paid: boolean
    amountTotal: number | null
    currency: string | null
    checkoutId?: string
    subscriptionId?: string
    matchesCheckout: boolean
}

interface PaymentResourceBase<T extends string> {
    type: T
    id: string
}

interface CheckoutSessionResource extends PaymentResourceBase<"checkout_session"> {
    mode: Checkout["mode"]
    status: VerifiedPaymentSession["status"]
    paid: boolean
    amountTotal: number | null
    currency: string | null
    checkoutId?: string
    customerId?: string
    subscriptionId?: string
}

interface InvoiceResource extends PaymentResourceBase<"invoice"> {
    status: SubscriptionInvoice["status"]
    amount: number
    currency: string
    checkoutId?: string
    customerId?: string
    subscriptionId?: string
    periodStart: Date
    periodEnd: Date
    paidAt?: Date
}

interface SubscriptionResource extends PaymentResourceBase<"subscription"> {
    checkoutId?: string
    customerId?: string
    cancelAtPeriodEnd: boolean
}

interface PaymentAdjustmentResourceBase extends PaymentResourceBase<"payment_adjustment"> {
    amount: number
    currency: string
    invoiceId?: string
    providerSessionId?: string
    reason?: string
}

interface RefundResource extends PaymentAdjustmentResourceBase {
    kind: "refund"
    status: "pending" | "succeeded" | "failed" | "canceled"
    operationId?: string
    chargeAmount?: number
    refundedAmount?: number
    fullRefund?: boolean
    failureReason?: string
}

interface DisputeResource extends PaymentAdjustmentResourceBase {
    kind: "dispute"
    status: "open" | "closed"
}

export type PaymentResource = CheckoutSessionResource | InvoiceResource | SubscriptionResource | RefundResource | DisputeResource

export type PaymentAdjustmentResource = Extract<PaymentResource, { type: "payment_adjustment" }>

export type PaymentAction =
    | { type: "invoice.updated" }
    | { type: "subscription.changed" }
    | { type: "subscription.ended", occurredAt: Date }
    | { type: "payment.adjustment" }

export interface PaymentEvent extends SurrealRecord {
    event: {
        id: string
        type: string
        time?: string
    }
    checkout?: Checkout & string
    subscription?: Subscription & string
    invoice?: SubscriptionInvoice & string
    related?: PaymentReference
    resource?: PaymentResource
    receivedAt: string
}

export type PaymentAdjustmentStatus = "pending" | "completed" | "failed" | "canceled" | "review" | "debited" | "resolved"
export type PaymentAdjustmentReason = "insufficient_balance" | "partial_refund" | "dispute" | "provider_conflict"
export type PaymentAdjustmentResolution = "automatic_debit" | "automatic_no_debit" | "admin_debit" | "admin_no_debit" | "admin_provider_succeeded" | "admin_provider_not_succeeded" | "admin_no_action"

interface PaymentAdjustmentBase extends SurrealRecord {
    events: Array<PaymentEvent & string>
    resolvedBy?: User & string
    resolvedAt?: string
    createdAt: string
    updatedAt?: string
    history?: Array<PaymentHistory & string>
}

interface ProviderPaymentAdjustment extends PaymentAdjustmentBase {
    kind: "provider_adjustment"
    target: (Checkout & string) | (SubscriptionInvoice & string)
    status: "review" | "debited" | "resolved"
    reason?: "insufficient_balance" | "partial_refund" | "dispute"
    resolution?: "automatic_debit" | "automatic_no_debit" | "admin_debit" | "admin_no_debit"
    debitAppliedAt?: string
    providerResourceId?: never
    refundInvoice?: never
    cancelAtPeriodEnd?: never
}

interface VoluntaryRefundAdjustment extends PaymentAdjustmentBase {
    kind: "voluntary_refund"
    target: (Checkout & string) | (SubscriptionInvoice & string)
    status: "pending" | "completed" | "failed" | "canceled" | "review"
    reason?: "insufficient_balance" | "provider_conflict"
    resolution?: "admin_provider_succeeded" | "admin_provider_not_succeeded" | "admin_no_action"
    providerResourceId?: string
    debitAppliedAt?: string
    refundInvoice?: never
    cancelAtPeriodEnd?: never
}

interface MembershipCancellationAdjustment extends PaymentAdjustmentBase {
    kind: "membership_cancellation"
    target: Subscription & string
    status: "pending" | "completed" | "failed" | "review"
    reason?: never
    resolution?: "admin_provider_succeeded" | "admin_no_action"
    providerResourceId?: string
    refundInvoice?: SubscriptionInvoice & string
    cancelAtPeriodEnd: boolean
    debitAppliedAt?: never
}

export type PaymentAdjustment = ProviderPaymentAdjustment | VoluntaryRefundAdjustment | MembershipCancellationAdjustment

export interface PaymentConfirmation {
    event: PaymentEvent["event"]
    action?: PaymentAction
    related?: PaymentReference
    resource?: PaymentResource
    providerSessionId?: string
    status?: "complete" | "expired"
}

interface PaymentRefundRequestBase {
    operationId: string
    amount: number
    currency: string
    providerResourceId?: string
}

interface PaymentRefundBySessionRequest extends PaymentRefundRequestBase {
    providerSessionId: string
    providerInvoiceId?: never
}

interface PaymentRefundByInvoiceRequest extends PaymentRefundRequestBase {
    providerSessionId?: never
    providerInvoiceId: string
}

export type PaymentRefundRequest = PaymentRefundBySessionRequest | PaymentRefundByInvoiceRequest

export interface PaymentRefundResult {
    providerResourceId?: string
    status: "pending" | "succeeded" | "failed" | "canceled"
    failureReason?: string
}

export interface PaymentCancellationResult {
    providerSubscriptionId: string
    cancelAtPeriodEnd: boolean
}

export interface PaymentCancellationRequest {
    operationId: string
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
    expireCheckoutSession?(checkout: Pick<Checkout, "id" | "mode" | "total" | "currency" | "provider">): Promise<VerifiedPaymentSession["status"]>
    inspectCheckoutSession?(checkout: Pick<Checkout, "id" | "mode" | "total" | "currency" | "provider">): Promise<ProviderCheckoutSnapshot>
    reconcileRefund(request: PaymentRefundRequest): Promise<PaymentRefundResult | undefined>
    refundPayment(request: PaymentRefundRequest): Promise<PaymentRefundResult>
    cancelSubscription(request: PaymentCancellationRequest): Promise<PaymentCancellationResult>
    confirmPayment(rawBody: Uint8Array, signature: string): Promise<PaymentConfirmation>
}
