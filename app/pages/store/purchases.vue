<script setup lang="ts">
import type { CheckoutPurchaseHistoryItem, CheckoutResult, MembershipHistoryItem, PaymentAdjustmentReview } from "@@/shared/types/requests"
import { extractId } from "@@/shared/utils/records"

const route = useRoute()
const hints = useHints()
const session = getSession()
const settings = useSettings()
const paymentTestClock = useRuntimeConfig().public.paymentTestClock

const productHistory = await useAuthenticatedDatasource<CheckoutPurchaseHistoryItem[]>("/api/store/purchases")
const membershipHistory = await useAuthenticatedDatasource<MembershipHistoryItem[]>("/api/store/subscriptions/history")

const processingCheckoutId = ref<CheckoutPurchaseHistoryItem["id"]>()
const processingPaymentOperationId = ref<string>()
const refreshing = ref(false)
const isProcessingCheckout = computed(() => processingCheckoutId.value !== undefined)
const isProcessingPaymentOperation = computed(() => processingPaymentOperationId.value !== undefined)

const products = computed(() => productHistory.data.value ?? [])

const purchaseHistoryStatus = computed(() => {
    if (productHistory.pending.value) return { message: "Loading purchases...", color: "info", role: "status" }
    if (productHistory.error.value) return { message: "Unable to load purchase history.", color: "danger", role: "alert" }
    if (!products.value.length) return { message: "No purchases yet.", color: "empty-state", role: "status" }
})

const historiesPending = computed(() => productHistory.pending.value || membershipHistory.pending.value)
const checkoutStatusLabel = computed(() => productHistory.pending.value
    ? "Checking..."
    : productHistory.error.value
        ? "Retry status check"
        : "Check payment status")

async function refreshPurchaseHistory() {
    await Promise.all([productHistory.refresh(), membershipHistory.refresh()])
}

async function refreshPage() {
    refreshing.value = true
    try {
        await Promise.all([
            refreshPurchaseHistory(),
            session.refreshProfile().catch(error => hints.addError("Unable to refresh your profile.", error)),
        ])
    }
    finally {
        refreshing.value = false
    }
}

function hasPendingTokenCredit(checkout: CheckoutPurchaseHistoryItem) {
    return checkout.mode === "payment" && checkout.items.some(item => item.type === "tokens" && item.status === "pending")
}

function hasDeliveredTokens(checkout: CheckoutPurchaseHistoryItem) {
    return checkout.mode === "payment" && checkout.items.some(item => item.type === "tokens" && item.status === "fulfilled")
}

function refundLabel(status?: string) {
    if (status === "completed") return "refunded"
    else return status
}

function canRefundCheckout(checkout: CheckoutPurchaseHistoryItem) {
    return checkout.mode === "payment"
        && checkout.status === "complete"
        && checkout.refundStatus === undefined
        && hasDeliveredTokens(checkout)
        && isWithinRefundWindow(checkout.completedAt, paymentTestClock)
}

const checkoutRows = computed(() => {
    return products.value.map(checkout => ({
        ...checkout,
        canResume: checkout.status === "open",
        canRetry: checkout.status === "expired" || checkout.status === "failed",
        canRefund: canRefundCheckout(checkout),
        showPendingTokenCredit: checkout.status === "complete" && hasPendingTokenCredit(checkout),
        isRefunding: processingPaymentOperationId.value === checkout.id,
        isPreparingCheckout: processingCheckoutId.value === checkout.id,
    }))
})

const checkoutSessionId = computed(() => route.query.session_id)
const returnedCheckout = computed(() => products.value.find(checkout => checkout.provider.sessionId === checkoutSessionId.value))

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

function showRefundOutcome(result: PaymentAdjustmentReview) {
    if (result.status === "completed") {
        hints.addSuccess(result.targetType === "subscriptionInvoice"
            ? "Refund completed and membership canceled."
            : "Refund completed.")
    }
    else if (result.status === "failed") {
        hints.addWarning(result.targetType === "subscriptionInvoice"
            ? "The refund failed and the membership remains active. Reserved tokens were restored if wallet capacity allowed."
            : "The refund failed. Reserved tokens were restored if wallet capacity allowed.")
    }
    else if (result.status === "canceled") {
        hints.addWarning(result.targetType === "subscriptionInvoice"
            ? "The refund was canceled and the membership remains active. Reserved tokens were restored if wallet capacity allowed."
            : "The refund was canceled. Reserved tokens were restored if wallet capacity allowed.")
    }
    else if (result.status === "review") {
        hints.addWarning(result.targetType === "subscriptionInvoice"
            ? "The refund requires administrator review; the membership remains active until it is resolved."
            : "The refund requires administrator review.")
    }
    else {
        hints.addMessage(result.targetType === "subscriptionInvoice"
            ? "The refund is awaiting provider confirmation; membership cancellation will follow only if it succeeds."
            : "The refund is awaiting provider confirmation.")
    }
}

async function requestRefund(path: string, operationId: string, membershipInvoice = false) {
    if (processingPaymentOperationId.value) return

    processingPaymentOperationId.value = operationId
    try {
        const result = await useApi<PaymentAdjustmentReview>(path, { method: "POST" })
        await refreshAfterPaymentAction()
        showRefundOutcome(result)
    }
    catch (error) {
        hints.addError(membershipInvoice
            ? "Unable to complete the invoice refund and membership cancellation."
            : "Unable to request a refund.", error)
    }
    finally {
        processingPaymentOperationId.value = undefined
    }
}

async function refundCheckout(checkout: CheckoutPurchaseHistoryItem) {
    await requestRefund(`/api/store/purchases/${extractId(checkout.id)}/refund`, checkout.id)
}

async function refundInvoice(invoice: MembershipHistoryItem["invoices"][number]) {
    await requestRefund("/api/profile/membership/refund", invoice.id, true)
}

async function cancelMembership(membership: MembershipHistoryItem) {
    if (processingPaymentOperationId.value) return

    processingPaymentOperationId.value = membership.id
    try {
        const result = await useApi<PaymentAdjustmentReview>("/api/profile/membership/cancel", {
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
            <ButtonSpinner class="primary" :loading="historiesPending || refreshing" @click="refreshPage">
                <i class="fa-solid fa-rotate"></i>
                <span>Refresh</span>
            </ButtonSpinner>
        </header>
        <StatusBanner v-if="checkoutReturnStatus" :status="checkoutReturnStatus" class="border p-4" />
        <ButtonSpinner v-if="checkoutSessionId && returnedCheckout?.status !== 'complete'" class="secondary" type="button" :loading="productHistory.pending.value" @click="loadCheckoutHistory">
            {{ checkoutStatusLabel }}
        </ButtonSpinner>
        <MembershipHistory :memberships="membershipHistory.data.value ?? []" :pending="membershipHistory.pending.value" :has-error="!!membershipHistory.error.value" :processing-payment-operation-id="processingPaymentOperationId" @refund-invoice="refundInvoice" @cancel-membership="cancelMembership" />
        <section class="column g-2" aria-labelledby="purchase-history-heading">
            <StatusBanner v-if="purchaseHistoryStatus" :status="purchaseHistoryStatus" class="p-4" />
            <ol v-else-if="products.length" class="box column g-2 p-3">
                <li v-for="checkout in checkoutRows" :key="checkout.id" class="purchase row wrap inline between g-1">
                    <Tag v-if="checkout.refundStatus" class="warning capitalize" width="6rem" :label="refundLabel(checkout.refundStatus)" />
                    <Tag v-if="checkout.showPendingTokenCredit" class="warning capitalize" label="credit pending" />
                    <Tag v-else class="info capitalize" width="6rem" :label="checkout.status" />
                    <Tag class="secondary f-1 b-0">
                        {{ checkout.items.map(item => `${item.name} × ${item.quantity}`).join(", ") }}
                    </Tag>
                    <ButtonSpinner v-if="checkout.canRefund" class="tag primary f-1 b-0" type="button" :loading="checkout.isRefunding" :disabled="isProcessingPaymentOperation" :aria-label="`Request refund for ${checkout.id}`" @click="refundCheckout(checkout)">
                        Refund
                    </ButtonSpinner>
                    <ButtonSpinner v-if="checkout.canResume" class="tag primary f-1 b-0" type="button" :loading="checkout.isPreparingCheckout" :disabled="isProcessingCheckout" :aria-label="`Resume checkout ${checkout.id}`" @click="resumeCheckout(checkout)">
                        {{ checkout.isPreparingCheckout ? "Preparing Checkout..." : "Resume" }}
                    </ButtonSpinner>
                    <ButtonSpinner v-else-if="checkout.canRetry" class="tag primary f-1 b-0" type="button" :loading="checkout.isPreparingCheckout" :disabled="isProcessingCheckout" :aria-label="`Retry checkout ${checkout.id}`" @click="retryCheckout(checkout)">
                        {{ checkout.isPreparingCheckout ? "Preparing Checkout..." : "Retry" }}
                    </ButtonSpinner>
                    <Tag class="link" width="6rem" :label="formatAs('currency', checkout.total / 100, checkout.currency)" />
                    <DurationTag width="4rem" :time="checkout.createdAt" />
                </li>
            </ol>
        </section>
    </article>
</template>