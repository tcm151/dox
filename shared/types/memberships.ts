import type { Checkout, PaymentAdjustmentStatus, Subscription, SubscriptionBenefit, SubscriptionInterval, SubscriptionInvoice } from "./payments"

export type MembershipInvoiceHistoryItem = Pick<SubscriptionInvoice, "id" | "status" | "amount" | "currency" | "periodStart" | "periodEnd" | "paidAt" | "createdAt"> & {
    benefit?: {
        status: SubscriptionBenefit["status"]
        tokens?: number
    }
    refundStatus?: PaymentAdjustmentStatus
}

export type MembershipHistoryItem = Pick<Subscription, "id" | "status" | "startsAt" | "expiresAt" | "cancelAtExpiry" | "canceledAt" | "createdAt"> & {
    currency: Checkout["currency"]
    invoices: MembershipInvoiceHistoryItem[]
    cancellationStatus?: PaymentAdjustmentStatus
    offer: {
        name: Checkout["items"][number]["name"]
        price: Checkout["items"][number]["price"]
        quantity: Checkout["items"][number]["quantity"]
        interval?: SubscriptionInterval
        tier?: string
    }
}
