import type { Checkout, Subscription, SubscriptionInterval } from "./payments"

export type MembershipHistoryItem = Pick<Subscription, "id" | "status" | "startsAt" | "expiresAt" | "cancelAtExpiry" | "canceledAt" | "createdAt"> & {
    currency: Checkout["currency"]
    offer: {
        name: Checkout["items"][number]["name"]
        price: Checkout["items"][number]["price"]
        quantity: Checkout["items"][number]["quantity"]
        interval?: SubscriptionInterval
        tier?: string
    }
}
