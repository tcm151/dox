<script setup lang="ts">
import type { MembershipHistoryItem } from "@@/shared/types/memberships"
import type { CheckoutPurchaseHistoryItem, CheckoutResult, PaymentAdjustmentActionReview } from "@@/shared/types/payments"
import { extractId } from "@@/shared/utils/records"

const route = useRoute()
const hints = useHints()
const session = getSession()
const settings = useSettings()

const productHistory = await useAuthenticatedDatasource<CheckoutPurchaseHistoryItem[]>("/api/store/purchases")
const membershipHistory = await useAuthenticatedDatasource<MembershipHistoryItem[]>("/api/store/subscriptions/history")

const processingCheckoutId = ref<CheckoutPurchaseHistoryItem["id"]>()
const processingPaymentOperationId = ref<string>()
const isProcessingCheckout = computed(() => processingCheckoutId.value !== undefined)
const isProcessingPaymentOperation = computed(() => processingPaymentOperationId.value !== undefined)

const products = computed(() => productHistory.data.value ?? [])
const memberships = computed(() => membershipHistory.data.value ?? [])

const purchaseHistoryStatus = computed(() => {
    if (productHistory.pending.value) return { message: "Loading purchases...", color: "info", role: "status" }
    if (productHistory.error.value) return { message: "Unable to load purchase history.", color: "danger", role: "alert" }
    if (!products.value.length) return { message: "No purchases yet.", color: "empty-state", role: "status" }
})

const membershipHistoryStatus = computed(() => {
    if (membershipHistory.pending.value) return { message: "Loading membership history...", color: "info", role: "status" }
    if (membershipHistory.error.value) return { message: "Unable to load membership history.", color: "danger", role: "alert" }
})

const historiesPending = computed(() => productHistory.pending.value || membershipHistory.pending.value)
const checkoutStatusLabel = computed(() => productHistory.pending.value
    ? "Checking..."
    : productHistory.error.value
        ? "Retry status check"
        : "Check payment status")

const refundWindowMs = 48 * 60 * 60 * 1000

function membershipStatusType(status: MembershipHistoryItem["status"]) {
    if (status === "active") return "positive"
    if (status === "overdue") return "warning"
    if (status === "pending") return "info"
    return "secondary"
}

async function refreshPurchaseHistory() {
    await Promise.all([productHistory.refresh(), membershipHistory.refresh()])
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
    return products.value.map(checkout => ({
        ...checkout,
        canResume: checkout.mode === "payment" && checkout.status === "open",
        canRetry: checkout.mode === "payment" && (checkout.status === "expired" || checkout.status === "failed"),
        canRefund: canRefundCheckout(checkout),
        showPendingTokenCredit: checkout.status === "complete" && hasPendingTokenCredit(checkout),
        isRefunding: processingPaymentOperationId.value === checkout.id,
        isPreparingCheckout: processingCheckoutId.value === checkout.id,
    }))
})
const membershipRows = computed(() => {
    return memberships.value.map(membership => ({
        ...membership,
        canCancel: (membership.status === "active" || membership.status === "overdue")
            && !membership.cancelAtExpiry
            && !membership.cancellationStatus,
        isCanceling: processingPaymentOperationId.value === membership.id,
        invoices: membership.invoices.map(invoice => ({
            ...invoice,
            isRefunding: processingPaymentOperationId.value === invoice.id,
        })),
    }))
})
const checkoutSessionId = computed(() => {
    const id = route.query.session_id
    return route.query.checkout === "success" && typeof id === "string" && id.length > 0 ? id : undefined
})

const returnedCheckout = computed(() => {
    const sessionId = checkoutSessionId.value
    return sessionId
        ? products.value.find(checkout => checkout.provider.sessionId === sessionId)
        : undefined
})

const checkoutReturnStatus = computed(() => {
    if (route.query.checkout === "success") {
        if (!checkoutSessionId.value) return { message: "The Checkout return did not include a session ID, so its status cannot be matched to purchase history.", color: "info", role: "status" }
        if (productHistory.pending.value) return { message: "Loading the stored Checkout status...", color: "info", role: "status" }
        if (productHistory.error.value) return { message: "Unable to load purchase history. A browser return cannot confirm a payment.", color: "danger", role: "alert" }
        if (!returnedCheckout.value) {
            return {
                message: route.query.mode === "subscription"
                    ? "No matching subscription Checkout was found in your purchase history. Membership status is based on verified billing records."
                    : "No matching Checkout was found in your purchase history. No tokens were credited.",
                color: "info",
                role: "status",
            }
        }
        if (returnedCheckout.value.status === "complete") {
            if (returnedCheckout.value.mode === "subscription") {
                return { message: "The subscription payment was verified. Membership benefits are tracked separately and depend on verified invoice events.", color: "info", role: "status" }
            }
            if (hasPendingTokenCredit(returnedCheckout.value)) {
                return { message: "The payment was verified. Token delivery is pending, and will arrive within the next few minutes.", color: "info", role: "status" }
            }
            if (hasDeliveredTokens(returnedCheckout.value)) {
                return { message: "The payment was verified and the tokens were credited.", color: "info", role: "status" }
            }
            return { message: "The payment was verified, but no token item was fulfilled. Contact support.", color: "info", role: "status" }
        }
        if (returnedCheckout.value.status === "expired") {
            return {
                message: returnedCheckout.value.mode === "subscription"
                    ? "The subscription Checkout session expired. No membership benefits were applied."
                    : "The Checkout session expired. No tokens were credited.",
                color: "info",
                role: "status",
            }
        }
        if (returnedCheckout.value.status === "failed") {
            return {
                message: returnedCheckout.value.mode === "subscription"
                    ? "The subscription Checkout attempt failed. No membership benefits were applied."
                    : "The Checkout attempt failed. No tokens were credited.",
                color: "info",
                role: "status",
            }
        }
        return {
            message: returnedCheckout.value.mode === "subscription"
                ? "Waiting for verified subscription payment confirmation. Membership benefits have not been confirmed."
                : "Waiting for the payment confirmation. No tokens have been credited.",
            color: "info",
            role: "status",
        }
    }
    if (route.query.checkout === "cancelled") {
        return {
            message: route.query.mode === "subscription"
                ? "Subscription Checkout was cancelled. No membership benefits were applied."
                : "Checkout was cancelled. No tokens were credited.",
            color: "info",
            role: "status",
        }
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
            <ButtonSpinner class="primary" :loading="historiesPending" @click="refreshPurchaseHistory">
                <i class="fa-solid fa-rotate"></i>
                <span>Refresh</span>
            </ButtonSpinner>
        </header>
        <StatusBanner v-if="checkoutReturnStatus" :status="checkoutReturnStatus" class="border p-4" />
        <ButtonSpinner v-if="checkoutSessionId && returnedCheckout?.status !== 'complete'" class="secondary" type="button" :loading="productHistory.pending.value" @click="loadCheckoutHistory">
            {{ checkoutStatusLabel }}
        </ButtonSpinner>
        <section v-if="memberships.length || membershipHistoryStatus" class="column g-2" aria-label="Membership history">
            <StatusBanner v-if="membershipHistoryStatus" :status="membershipHistoryStatus" class="p-4" />
            <article v-for="membership in membershipRows" :key="membership.id" class="box column g-2 p-3">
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
                <footer v-if="membership.canCancel" class="row wrap g-2">
                    <ButtonSpinner class="small secondary" type="button" :loading="membership.isCanceling" :disabled="isProcessingPaymentOperation" :aria-label="`Cancel membership ${membership.id}`" @click="cancelMembership(membership)">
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
                            <ButtonSpinner v-if="canRefundInvoice(invoice)" class="small secondary" type="button" :loading="invoice.isRefunding" :disabled="isProcessingPaymentOperation" :aria-label="`Request invoice refund ${invoice.id}`" @click="refundInvoice(invoice)">
                                Request invoice refund
                            </ButtonSpinner>
                        </li>
                    </ul>
                </section>
            </article>
        </section>
        <section class="column g-2" aria-labelledby="purchase-history-heading">
            <StatusBanner v-if="purchaseHistoryStatus" :status="purchaseHistoryStatus" class="p-4" />
            <ol v-else-if="products.length" class="box column g-2 p-3">
                <li v-for="checkout in checkoutRows" :key="checkout.id" class="purchase row wrap inline between g-1">
                    <Tag class="info capitalize" width="6rem" :label="checkout.status" />
                    <Tag class="link" width="8rem">
                        {{ (checkout.total / 100).toFixed(2) }} {{ checkout.currency.toUpperCase() }}
                    </Tag>
                    <Tag class="secondary f-1">
                        {{ checkout.items.map(item => `${item.name} × ${item.quantity}`).join(", ") }}
                    </Tag>
                    <Tag v-if="checkout.showPendingTokenCredit" class="warning capitalize" label="credit pending" />
                    <Tag v-if="checkout.refundStatus" class="warning capitalize" :label="`refund ${checkout.refundStatus.replace(/_/g, ' ')}`" />
                    <ButtonSpinner v-if="checkout.canRefund" class="tag primary" type="button" :loading="checkout.isRefunding" :disabled="isProcessingPaymentOperation" :aria-label="`Request refund for ${checkout.id}`" @click="refundCheckout(checkout)">
                        Request Refund
                    </ButtonSpinner>
                    <ButtonSpinner v-if="checkout.canResume" class="tag primary" type="button" :loading="checkout.isPreparingCheckout" :disabled="isProcessingCheckout" :aria-label="`Resume checkout ${checkout.id}`" @click="resumeCheckout(checkout)">
                        {{ checkout.isPreparingCheckout ? "Preparing Checkout..." : "Resume" }}
                    </ButtonSpinner>
                    <ButtonSpinner v-else-if="checkout.canRetry" class="tag primary" type="button" :loading="checkout.isPreparingCheckout" :disabled="isProcessingCheckout" :aria-label="`Retry checkout ${checkout.id}`" @click="retryCheckout(checkout)">
                        {{ checkout.isPreparingCheckout ? "Preparing Checkout..." : "Retry" }}
                    </ButtonSpinner>
                </li>
            </ol>
        </section>
    </article>
</template>