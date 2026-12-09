<script setup lang="ts">
import type { MembershipHistoryItem } from "@@/shared/types/memberships"
import type { Checkout, CheckoutResult } from "@@/shared/types/payments"

const route = useRoute()
const hints = useHints()
const session = getSession()
const settings = useSettings()

const { data: purchases, pending, error, refresh } = await useAuthenticatedDatasource<Checkout[]>("/api/store/purchases")
const { data: membershipData, pending: membershipPending, error: membershipError, refresh: refreshMemberships } = await useAuthenticatedDatasource<MembershipHistoryItem[]>("/api/store/subscriptions/history")

const processingCheckoutId = ref<Checkout["id"]>()
const checkoutHistory = computed(() => purchases.value ?? [])
const membershipHistory = computed(() => membershipData.value ?? [])

function membershipStatusType(status: MembershipHistoryItem["status"]) {
    if (status === "active") return "positive"
    if (status === "overdue") return "warning"
    if (status === "pending") return "info"
    return "secondary"
}

async function refreshPurchaseHistory() {
    await Promise.all([refresh(), refreshMemberships()])
}

function hasPendingTokenCredit(checkout: Checkout) {
    return checkout.mode === "payment" && checkout.items.some(item => item.type === "tokens" && item.status === "pending")
}

function hasDeliveredTokens(checkout: Checkout) {
    return checkout.mode === "payment" && checkout.items.some(item => item.type === "tokens" && item.status === "fulfilled")
}

const checkoutRows = computed(() => {
    const checkoutEnabled = settings.app.payments.checkout.enabled
    return checkoutHistory.value.map(checkout => ({
        ...checkout,
        canResume: checkoutEnabled && checkout.mode === "payment" && checkout.status === "open",
        canRetry: checkoutEnabled && checkout.mode === "payment" && (checkout.status === "expired" || checkout.status === "failed"),
        hasPendingTokenCredit: hasPendingTokenCredit(checkout),
    }))
})
const checkoutSessionId = computed(() => {
    const id = route.query.session_id
    return route.query.checkout === "success" && typeof id === "string" && id.length > 0 ? id : undefined
})

const returnedCheckout = computed(() => {
    const sessionId = checkoutSessionId.value
    return sessionId
        ? checkoutHistory.value.find(checkout => checkout.provider.sessionId === sessionId)
        : undefined
})

const checkoutReturnMessage = computed(() => {
    if (route.query.checkout === "success") {
        if (!checkoutSessionId.value) return "The Checkout return did not include a session ID, so its status cannot be matched to purchase history."
        if (pending.value) return "Loading the stored Checkout status..."
        if (error.value) return "Unable to load purchase history. A browser return cannot confirm a payment."
    if (!returnedCheckout.value) {
        return route.query.mode === "subscription"
            ? "No matching subscription Checkout was found in your purchase history. Membership status is based on verified billing records."
            : "No matching Checkout was found in your purchase history. No tokens were credited."
    }
        if (returnedCheckout.value.status === "complete") {
        if (returnedCheckout.value.mode === "subscription") {
            return "The subscription payment was verified. Membership benefits are tracked separately and depend on verified invoice events."
        }
        return hasPendingTokenCredit(returnedCheckout.value)
                ? "The payment was verified. Token delivery is pending, and will arrive within the next few minutes."
            : hasDeliveredTokens(returnedCheckout.value)
                    ? "The payment was verified and the tokens were credited."
                    : "The payment was verified, but no token item was fulfilled. Contact support."
        }
    if (returnedCheckout.value.status === "expired") {
        return returnedCheckout.value.mode === "subscription"
            ? "The subscription Checkout session expired. No membership benefits were applied."
            : "The Checkout session expired. No tokens were credited."
    }
    if (returnedCheckout.value.status === "failed") {
        return returnedCheckout.value.mode === "subscription"
            ? "The subscription Checkout attempt failed. No membership benefits were applied."
            : "The Checkout attempt failed. No tokens were credited."
    }
    return returnedCheckout.value.mode === "subscription"
        ? "Waiting for verified subscription payment confirmation. Membership benefits have not been confirmed."
        : "Waiting for the payment confirmation. No tokens have been credited."
    }
    if (route.query.checkout === "cancelled") {
    return route.query.mode === "subscription"
        ? "Subscription Checkout was cancelled. No membership benefits were applied."
        : "Checkout was cancelled. No tokens were credited."
    }
})

async function loadCheckoutHistory() {
    await refreshPurchaseHistory()
    if (returnedCheckout.value?.status === "complete" && hasDeliveredTokens(returnedCheckout.value)) {
        try {
            await session.refreshProfile()
        }
        catch (error) {
            hints.addError("Unable to refresh your token balance.", error)
        }
    }
}

async function resumeCheckout(checkout: Checkout) {
    if (processingCheckoutId.value) return

    processingCheckoutId.value = checkout.id
    try {
        const result = await useApi<CheckoutResult>("/api/store/purchases/resume", {
            body: { checkoutId: checkout.id },
        })

        if (result.status === "redirect") {
            await navigateTo(result.url, { external: true })
            return
        }

        if (result.status === "complete") {
            await navigateTo({
                path: "/store/purchases",
                query: { checkout: "success", mode: result.mode, session_id: result.sessionId },
            })
        }
        await loadCheckoutHistory()
    }
    catch (error) {
        hints.addError("Unable to resume Checkout.", error)
    }
    finally {
        processingCheckoutId.value = undefined
    }
}

async function retryCheckout(checkout: Checkout) {
    if (processingCheckoutId.value) return

    processingCheckoutId.value = checkout.id
    try {
        const result = await useApi<CheckoutResult>("/api/store/purchases/retry", {
            body: { checkoutId: checkout.id },
        })
        await navigateTo(result.url, { external: true })
    }
    catch (error) {
        hints.addError("Unable to retry Checkout.", error)
    }
    finally {
        processingCheckoutId.value = undefined
    }
}
</script>

<template>
    <article class="content-width column g-2 p-4">
        <header class="row wrap inline between g-2">
            <h1>Purchase History</h1>
            <ButtonSpinner class="primary" :loading="pending || membershipPending" @click="refreshPurchaseHistory">
                <i class="fa-solid fa-rotate"></i>
                <span>Refresh</span>
            </ButtonSpinner>
        </header>
        <p v-if="checkoutReturnMessage" class="box info border p-4" role="status">{{ checkoutReturnMessage }}</p>
        <ButtonSpinner v-if="checkoutSessionId && returnedCheckout?.status !== 'complete'" class="secondary" type="button" :loading="pending" @click="loadCheckoutHistory">
            {{ pending ? "Checking..." : error ? "Retry status check" : "Check payment status" }}
        </ButtonSpinner>
        <section class="column g-2" aria-labelledby="purchase-history-heading">
            <p v-if="pending" class="box info p-4" role="status">
                Loading purchases...
            </p>
            <section v-else-if="error" class="box empty-state" role="alert">
                <p>Unable to load purchase history.</p>
            </section>
            <section v-else-if="checkoutHistory.length === 0" class="box empty-state" aria-live="polite">
                <p>No purchases yet.</p>
            </section>
            <ol v-else class="box column g-2 p-3">
                <li v-for="checkout in checkoutRows" :key="checkout.id" class="purchase row wrap inline between g-1">
                    <Tag class="info capitalize" width="6rem" :label="checkout.status" />
                    <Tag class="link" width="8rem">
                        {{ (checkout.total / 100).toFixed(2) }} {{ checkout.currency.toUpperCase() }}
                    </Tag>
                    <Tag class="secondary f-1">
                        {{ checkout.items.map(item => `${item.name} × ${item.quantity}`).join(", ") }}
                    </Tag>
                    <Tag v-if="checkout.status === 'complete' && checkout.hasPendingTokenCredit" class="warning capitalize" label="credit pending" />
                    <ButtonSpinner v-if="checkout.canResume" class="tag primary" type="button" :loading="processingCheckoutId === checkout.id" :disabled="processingCheckoutId !== undefined" :aria-label="`Resume checkout ${checkout.id}`" @click="resumeCheckout(checkout)">
                        {{ processingCheckoutId === checkout.id ? "Preparing Checkout..." : "Resume" }}
                    </ButtonSpinner>
                    <ButtonSpinner v-else-if="checkout.canRetry" class="tag primary" type="button" :loading="processingCheckoutId === checkout.id" :disabled="processingCheckoutId !== undefined" :aria-label="`Retry checkout ${checkout.id}`" @click="retryCheckout(checkout)">
                        {{ processingCheckoutId === checkout.id ? "Preparing Checkout..." : "Retry" }}
                    </ButtonSpinner>
                </li>
            </ol>
        </section>
        <section class="column g-2" aria-labelledby="membership-history-heading">
            <h2 id="membership-history-heading">Membership history</h2>
            <p v-if="membershipPending" class="box info p-4" role="status">Loading membership history...</p>
            <section v-else-if="membershipError" class="box empty-state" role="alert">
                <p>Unable to load membership history.</p>
            </section>
            <section v-else-if="membershipHistory.length === 0" class="box empty-state" aria-live="polite">
                <p>No membership history yet.</p>
            </section>
            <article v-for="membership in membershipHistory" v-else :key="membership.id" class="box column g-2 p-3">
                <header class="row wrap inline between g-2">
                    <div class="column g-1">
                        <h3>{{ membership.offer.name }}</h3>
                        <span v-if="membership.offer.tier">Tier: {{ membership.offer.tier }}</span>
                        <span v-if="membership.offer.interval">
                            {{ membership.offer.interval === "week" ? "Weekly" : membership.offer.interval === "month" ? "Monthly" : "Yearly" }}
                            · {{ formatAs("currency", membership.offer.price / 100, membership.currency) }}
                        </span>
                    </div>
                    <Tag :type="membershipStatusType(membership.status)" class="capitalize" :label="membership.status" />
                </header>
                <p v-if="membership.cancelAtExpiry && membership.expiresAt">
                    Cancellation scheduled for {{ formatAs("datetime", membership.expiresAt) }}.
                </p>
                <p v-else-if="membership.status === 'active' && membership.expiresAt">
                    Membership active through {{ formatAs("datetime", membership.expiresAt) }}.
                </p>
                <p v-else-if="membership.status === 'overdue' && membership.expiresAt">
                    The paid membership period ended {{ formatAs("datetime", membership.expiresAt) }}.
                </p>
                <p v-else-if="membership.status === 'pending'">
                    Waiting for a verified paid invoice to establish the membership period.
                </p>
                <p v-if="membership.status === 'canceled' && membership.canceledAt">
                    Canceled {{ formatAs("datetime", membership.canceledAt) }}.
                </p>
            </article>
        </section>
    </article>
</template>