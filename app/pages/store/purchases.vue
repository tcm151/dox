<script setup lang="ts">
import type { MembershipHistoryItem } from "@@/shared/types/memberships"
import type { CheckoutPurchaseHistoryItem, CheckoutResult, PaymentAdjustmentActionReview } from "@@/shared/types/payments"
import { extractId } from "@@/shared/utils/records"

const route = useRoute()
const hints = useHints()
const session = getSession()
const settings = useSettings()

const { data: purchases, pending, error, refresh } = await useAuthenticatedDatasource<CheckoutPurchaseHistoryItem[]>("/api/store/purchases")
const { data: membershipData, pending: membershipPending, error: membershipError, refresh: refreshMemberships } = await useAuthenticatedDatasource<MembershipHistoryItem[]>("/api/store/subscriptions/history")

const processingCheckoutId = ref<CheckoutPurchaseHistoryItem["id"]>()
const processingPaymentOperationId = ref<string>()
const checkoutHistory = computed(() => purchases.value ?? [])
const membershipHistory = computed(() => membershipData.value ?? [])
const refundWindowMs = 48 * 60 * 60 * 1000

function membershipStatusType(status: MembershipHistoryItem["status"]) {
    if (status === "active") return "positive"
    if (status === "overdue") return "warning"
    if (status === "pending") return "info"
    return "secondary"
}

async function refreshPurchaseHistory() {
    await Promise.all([refresh(), refreshMemberships()])
}

function hasPendingTokenCredit(checkout: CheckoutPurchaseHistoryItem) {
    return checkout.mode === "payment" && checkout.items.some(item => item.type === "tokens" && item.status === "pending")
}

function hasDeliveredTokens(checkout: CheckoutPurchaseHistoryItem) {
    return checkout.mode === "payment" && checkout.items.some(item => item.type === "tokens" && item.status === "fulfilled")
}

function isWithinRefundWindow(paidAt?: string) {
    if (!paidAt) return false
    const paidAtTime = Date.parse(paidAt)
    const age = Date.now() - paidAtTime
    return Number.isFinite(paidAtTime) && age >= 0 && age <= refundWindowMs
}

function canRefundCheckout(checkout: CheckoutPurchaseHistoryItem) {
    return checkout.mode === "payment"
        && checkout.status === "complete"
        && checkout.refundStatus === undefined
        && hasDeliveredTokens(checkout)
        && isWithinRefundWindow(checkout.completedAt)
}

function canRefundInvoice(invoice: MembershipHistoryItem["invoices"][number]) {
    return invoice.status === "paid"
        && invoice.refundStatus === undefined
        && isWithinRefundWindow(invoice.paidAt)
}

const checkoutRows = computed(() => {
    return checkoutHistory.value.map(checkout => ({
        ...checkout,
        canResume: checkout.mode === "payment" && checkout.status === "open",
        canRetry: checkout.mode === "payment" && (checkout.status === "expired" || checkout.status === "failed"),
        canRefund: canRefundCheckout(checkout),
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

async function resumeCheckout(checkout: CheckoutPurchaseHistoryItem) {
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

async function retryCheckout(checkout: CheckoutPurchaseHistoryItem) {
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

async function refreshAfterPaymentAction() {
    await refreshPurchaseHistory()
    try {
        await session.refreshProfile()
    }
    catch (error) {
        hints.addError("Unable to refresh your account balance.", error)
    }
}

function showRefundOutcome(result: PaymentAdjustmentActionReview) {
    if (result.status === "completed") {
        hints.addSuccess("Refund completed.")
    }
    else if (result.status === "failed") {
        hints.addWarning("The refund failed. Reserved tokens were restored if wallet capacity allowed.")
    }
    else if (result.status === "canceled") {
        hints.addWarning("The refund was canceled. Reserved tokens were restored if wallet capacity allowed.")
    }
    else if (result.status === "review") {
        hints.addWarning("The refund requires administrator review.")
    }
    else {
        hints.addMessage("The refund is awaiting provider confirmation.")
    }
}

async function requestRefund(path: string, operationId: string) {
    if (processingPaymentOperationId.value) return

    processingPaymentOperationId.value = operationId
    try {
        const result = await useApi<PaymentAdjustmentActionReview>(path, { method: "POST" })
        await refreshAfterPaymentAction()
        showRefundOutcome(result)
    }
    catch (error) {
        hints.addError("Unable to request a refund.", error)
    }
    finally {
        processingPaymentOperationId.value = undefined
    }
}

async function refundCheckout(checkout: CheckoutPurchaseHistoryItem) {
    await requestRefund(`/api/store/purchases/${extractId(checkout.id)}/refund`, checkout.id)
}

async function refundInvoice(invoice: MembershipHistoryItem["invoices"][number]) {
    await requestRefund(`/api/store/subscriptions/invoices/${extractId(invoice.id)}/refund`, invoice.id)
}

async function cancelMembership(membership: MembershipHistoryItem) {
    if (processingPaymentOperationId.value) return

    processingPaymentOperationId.value = membership.id
    try {
        const result = await useApi<PaymentAdjustmentActionReview>(`/api/store/subscriptions/${extractId(membership.id)}/cancel`, {
            method: "POST"
        })
        await refreshAfterPaymentAction()
        hints.addSuccess(result.cancelAtPeriodEnd
            ? "Membership cancellation is scheduled for the end of the paid period."
            : "Membership canceled.")
    }
    catch (error) {
        hints.addError("Unable to cancel the membership.", error)
    }
    finally {
        processingPaymentOperationId.value = undefined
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
                    <Tag v-if="checkout.refundStatus" class="warning capitalize" :label="`refund ${checkout.refundStatus.replace(/_/g, ' ')}`" />
                    <ButtonSpinner v-if="checkout.canRefund" class="tag secondary" type="button" :loading="processingPaymentOperationId === checkout.id" :disabled="processingPaymentOperationId !== undefined" :aria-label="`Request refund for ${checkout.id}`" @click="refundCheckout(checkout)">
                        Request refund
                    </ButtonSpinner>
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
                <p v-if="membership.cancellationStatus && membership.cancellationStatus !== 'completed'" class="box warning p-2" role="status">
                    Cancellation request: {{ membership.cancellationStatus.replace(/_/g, " ") }}. Contact an administrator if it remains unresolved.
                </p>
                <footer v-if="(membership.status === 'active' || membership.status === 'overdue') && !membership.cancelAtExpiry && !membership.cancellationStatus" class="row wrap g-2">
                    <ButtonSpinner class="small secondary" type="button" :loading="processingPaymentOperationId === membership.id" :disabled="processingPaymentOperationId !== undefined" :aria-label="`Cancel membership ${membership.id}`" @click="cancelMembership(membership)">
                        Cancel membership
                    </ButtonSpinner>
                </footer>
                <section v-if="membership.invoices.length" class="column g-1">
                    <h4>Invoice history</h4>
                    <ul class="column g-1" aria-label="Membership invoice history">
                        <li v-for="invoice in membership.invoices" :key="invoice.id" class="box column g-1 p-2">
                            <header class="row wrap inline between g-1">
                                <div class="row wrap g-1">
                                    <Tag :type="invoice.status === 'paid' ? 'positive' : invoice.status === 'failed' ? 'warning' : 'secondary'" class="capitalize" :label="invoice.status" />
                                    <Tag class="link" :label="formatAs('currency', invoice.amount / 100, invoice.currency)" />
                                </div>
                                <span v-if="invoice.paidAt">Paid {{ formatAs("datetime", invoice.paidAt) }}</span>
                            </header>
                            <p v-if="invoice.periodStart && invoice.periodEnd">
                                Period: {{ formatAs("datetime", invoice.periodStart) }} – {{ formatAs("datetime", invoice.periodEnd) }}
                            </p>
                            <p v-if="invoice.benefit">
                                Token stipend: {{ invoice.benefit.status }}<span v-if="invoice.benefit.tokens"> · {{ invoice.benefit.tokens.toLocaleString() }} tokens</span>
                            </p>
                            <Tag v-if="invoice.refundStatus" class="warning capitalize" :label="`refund ${invoice.refundStatus.replace(/_/g, ' ')}`" />
                            <ButtonSpinner v-if="canRefundInvoice(invoice)" class="small secondary" type="button" :loading="processingPaymentOperationId === invoice.id" :disabled="processingPaymentOperationId !== undefined" :aria-label="`Request invoice refund ${invoice.id}`" @click="refundInvoice(invoice)">
                                Request invoice refund
                            </ButtonSpinner>
                        </li>
                    </ul>
                </section>
            </article>
        </section>
    </article>
</template>