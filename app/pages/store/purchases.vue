<script setup lang="ts">
import type { CheckoutCancellationResult, CheckoutPurchaseHistoryItem, CheckoutResult, MembershipHistoryItem, PaymentAdjustmentReview } from "@@/shared/types/requests"
import PurchaseHistoryItem from "../../components/store/PurchaseHistoryItem.vue"
import { extractId } from "@@/shared/utils/records"

const route = useRoute()
const hints = useHints()
const session = getSession()
const settings = useSettings()
const paymentTestClock = useRuntimeConfig().public.paymentTestClock

const productHistory = await useAuthenticatedDatasource<CheckoutPurchaseHistoryItem[]>("/api/store/purchases")
const membershipHistory = await useAuthenticatedDatasource<MembershipHistoryItem[]>("/api/store/subscriptions/history")

const processingCheckoutId = ref<CheckoutPurchaseHistoryItem["id"]>()
const pendingCheckoutCancellations = ref<CheckoutPurchaseHistoryItem["id"][]>([])
const processingPaymentOperationId = ref<string>()
const refreshing = ref(false)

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
    if (!productHistory.error.value) {
        const openCheckoutIds = new Set(products.value
            .filter(checkout => checkout.status === "open")
            .map(checkout => checkout.id))
        pendingCheckoutCancellations.value = pendingCheckoutCancellations.value
            .filter(checkoutId => openCheckoutIds.has(checkoutId))
    }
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

function canRefundCheckout(checkout: CheckoutPurchaseHistoryItem) {
    return checkout.mode === "payment"
        && checkout.status === "complete"
        && checkout.refundStatus === undefined
        && hasDeliveredTokens(checkout)
        && isWithinRefundWindow(checkout.completedAt, paymentTestClock)
}

const checkoutGroups = computed(() => {
    const hasActionOrPendingState = (checkout: CheckoutPurchaseHistoryItem) => {
        return checkout.status === "creating"
            || checkout.status === "open"
            || checkout.status === "failed"
            || canRefundCheckout(checkout)
            || (checkout.status === "complete" && hasPendingTokenCredit(checkout))
            || (checkout.mode === "subscription" && checkout.status === "complete" && checkout.provider.subscriptionId === undefined)
            || checkout.refundStatus === "pending"
            || checkout.refundStatus === "review"
            || pendingCheckoutCancellations.value.includes(checkout.id)
    }
    const actionable = products.value.filter(hasActionOrPendingState)
    const resolved = products.value.filter(checkout => !hasActionOrPendingState(checkout))

    return [
        { id: "actionable", checkouts: actionable },
        { id: "resolved", checkouts: resolved },
    ].filter(group => group.checkouts.length > 0)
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

async function cancelCheckout(checkout: CheckoutPurchaseHistoryItem) {
    if (processingCheckoutId.value || checkout.status !== "open") return
    if (!window.confirm("Cancel this Checkout Session? This will stop the hosted checkout. It will not issue a refund or cancel an existing membership.")) return

    processingCheckoutId.value = checkout.id
    try {
        await useApi<CheckoutCancellationResult>(`/api/store/purchases/${extractId(checkout.id)}/expire`, {
            method: "POST",
        })
        if (!pendingCheckoutCancellations.value.includes(checkout.id)) {
            pendingCheckoutCancellations.value = [...pendingCheckoutCancellations.value, checkout.id]
        }
        await refreshPurchaseHistory()

        if (products.value.find(item => item.id === checkout.id)?.status === "open") {
            hints.addMessage("The Checkout Session expired at Stripe. Waiting for the signed event to update Purchase History.")
        }
        else {
            hints.addSuccess("Checkout canceled.")
        }
    }
    catch (error) {
        hints.addError("Unable to cancel Checkout.", error)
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
            <div v-for="group in checkoutGroups" :key="group.id" class="purchase-group column g-2" :data-group="group.id">
                <ol class="box column g-2 p-3">
                    <PurchaseHistoryItem
                        v-for="checkout in group.checkouts"
                        :key="checkout.id"
                        :checkout="checkout"
                        :can-refund="canRefundCheckout(checkout)"
                        :show-pending-token-credit="checkout.status === 'complete' && hasPendingTokenCredit(checkout)"
                        :is-cancellation-pending="pendingCheckoutCancellations.includes(checkout.id)"
                        :processing-checkout-id="processingCheckoutId"
                        :processing-payment-operation-id="processingPaymentOperationId"
                        @refund="refundCheckout"
                        @resume="resumeCheckout"
                        @cancel="cancelCheckout"
                        @retry="retryCheckout"
                    />
                </ol>
            </div>
        </section>
    </article>
</template>