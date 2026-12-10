<script setup lang="ts">
import type { PaymentAdjustmentReview, PaymentOperationRecovery, PaymentOperationResolution } from "@@/shared/types/payments"
import { extractId } from "@@/shared/utils/records"

const hints = useHints()
const reviews = await useAuthenticatedDatasource<PaymentOperationRecovery[]>("/api/admin/payments/operations")
const adjustments = await useAuthenticatedDatasource<PaymentAdjustmentReview[]>("/api/admin/payments/adjustments")

const activeOperationId = ref<string>()
const activeAdjustment = ref<string>()
const providerResourceIds = ref<Record<string, string>>({})
const refreshing = computed(() => reviews.pending.value || adjustments.pending.value)

const adjustmentStatus = computed(() => {
    if (adjustments.pending.value) return { message: "Loading adjustments...", color: "info", role: "status" }
    if (adjustments.error.value) return { message: "Unable to load adjustments.", color: "danger", role: "alert" }
    if (adjustments.data.value && !adjustments.data.value.length) return { message: "No provider payment adjustments are awaiting review.", color: "empty-state", role: "status" }
})

const operationStatus = computed(() => {
    if (reviews.pending.value) return { message: "Loading local payment operations...", color: "info", role: "status" }
    if (reviews.error.value) return { message: "Unable to load payment operations requiring recovery.", color: "danger", role: "alert" }
    if (reviews.data.value && !reviews.data.value.length) return { message: "No unresolved local payment operations require recovery.", color: "empty-state", role: "status" }
})

async function refreshReviews() {
    await Promise.all([reviews.refresh(), adjustments.refresh()])
}

function adjustmentReasonLabel(reason: PaymentAdjustmentReview["reason"]) {
    if (reason === "insufficient_balance") return "Insufficient wallet balance"
    if (reason === "partial_refund") return "Partial refund"
    if (reason === "dispute") return "Dispute"
    return "Provider evidence requires review"
}

function canDebit(review: PaymentAdjustmentReview) {
    return review.creditedTokens > 0 && review.owner.tokens >= review.creditedTokens
}

async function resolveAdjustment(review: PaymentAdjustmentReview, action: "debit" | "resolve") {
    if (activeAdjustment.value) return

    activeAdjustment.value = review.id
    try {
        await useApi(`/api/admin/payments/adjustments/${extractId(review.id)}/${action}`, {
            method: "POST",
        })
        hints.addSuccess(action === "debit" ? "Credited tokens debited." : "Payment adjustment resolved without a debit.")
        await adjustments.refresh()
    }
    catch (error) {
        hints.addError(readHttpError(error).message ?? "Unable to resolve the payment adjustment.", error)
    }
    finally {
        activeAdjustment.value = undefined
    }
}

function operationReasonLabel(reason: PaymentOperationRecovery["reason"]) {
    if (reason === "insufficient_balance") return "Reserved tokens could not be restored"
    if (reason === "provider_conflict") return "Conflicting provider evidence"
    return "Provider outcome could not be verified"
}

function hasUnresolvedRefund(operation: Extract<PaymentOperationRecovery, { kind: "membership_cancellation" }>) {
    return operation.linkedRefundStatus !== undefined
        && !["completed", "failed", "canceled"].includes(operation.linkedRefundStatus)
}

function canConfirmCancellation(operation: Extract<PaymentOperationRecovery, { kind: "membership_cancellation" }>) {
    if (hasUnresolvedRefund(operation)) return false
    if (operation.cancelAtPeriodEnd) return true
    return operation.linkedRefundStatus === "completed"
}

function canConfirmRefundSuccess(operation: Extract<PaymentOperationRecovery, { kind: "voluntary_refund" }>) {
    const hasProviderId = !!operation.providerResourceId || !!providerResourceIds.value[operation.id]?.trim()
    return hasProviderId && (operation.tokenAmount === 0 || operation.tokensReserved)
}

async function resolveOperation(operation: PaymentOperationRecovery, outcome: PaymentOperationResolution) {
    if (activeOperationId.value) return

    activeOperationId.value = operation.id
    try {
        await useApi(`/api/admin/payments/operations/${extractId(operation.id)}/resolve`, {
            method: "POST",
            body: {
                outcome,
                providerResourceId: providerResourceIds.value[operation.id]?.trim() || undefined,
            },
        })
    }
    catch (error) {
        hints.addError("Unable to resolve the payment operation.", error)
        activeOperationId.value = undefined
        return
    }

    activeOperationId.value = undefined
    try {
        await reviews.refresh()
    }
    catch (error) {
        hints.addError("The operation was recorded, but the recovery list could not be refreshed.", error)
        return
    }

    if (outcome === "no_action") {
        hints.addMessage("The operation remains in review; no wallet or membership state was changed.")
    }
    else if (reviews.data.value?.some(item => item.id === operation.id)) {
        hints.addWarning("The provider outcome was recorded, but the operation remains in review.")
    }
    else if (outcome === "provider_succeeded") {
        hints.addSuccess(operation.kind === "voluntary_refund"
            ? "The verified refund was finalized locally."
            : "The verified membership cancellation was applied locally.")
    }
    else {
        hints.addSuccess("The verified non-success refund outcome was recorded.")
    }
}
</script>

<template>
    <article class="content-width column g-3 p-4">
        <header class="row wrap inline between g-2">
            <h1>Payment Review</h1>
            <ButtonSpinner class="primary" :loading="refreshing" @click="refreshReviews">
                <i class="fa-solid fa-rotate"></i>
                <span>Refresh</span>
            </ButtonSpinner>
        </header>
        <section class="column g-2" aria-labelledby="adjustments-heading">
            <h2 id="adjustments-heading">Adjustments</h2>
            <StatusBanner v-if="adjustmentStatus" :status="adjustmentStatus" class="p-4" />
            <ul v-else-if="adjustments.data.value?.length" class="column g-2" aria-label="Adjustments awaiting review">
                <li v-for="review in adjustments.data.value" :key="review.id">
                    <article class="box column g-2 p-3">
                        <header class="row wrap inline between g-2">
                            <div class="column g-1">
                                <h3>{{ review.owner.name }}</h3>
                                <p>
                                    {{ review.targetType === "checkout" ? "Token purchase" : "Membership invoice" }} · {{ review.kind }}
                                </p>
                            </div>
                            <Tag type="warning" label="Needs review" />
                        </header>
                        <div class="row wrap g-1">
                            <Tag type="link" :label="formatAs('currency', review.amount / 100, review.currency)" />
                            <Tag type="secondary" :label="`Wallet: ${review.owner.tokens.toLocaleString()} tokens`" />
                            <Tag type="info" :label="`Credited: ${review.creditedTokens.toLocaleString()} tokens`" />
                            <Tag type="secondary" :label="adjustmentReasonLabel(review.reason)" />
                        </div>
                        <p v-if="review.creditedTokens > review.owner.tokens" class="box warning p-2" role="status">
                            Wallet balance is below the credited amount.
                        </p>
                        <footer class="row wrap g-2">
                            <ButtonSpinner class="small primary" :loading="activeAdjustment === review.id" :disabled="!!activeAdjustment || !canDebit(review)" @click="resolveAdjustment(review, 'debit')">
                                <i class="fa-solid fa-coins"></i>
                                <span>Debit full credited amount</span>
                            </ButtonSpinner>
                            <ButtonSpinner class="small secondary" :loading="activeAdjustment === review.id" :disabled="!!activeAdjustment" @click="resolveAdjustment(review, 'resolve')">
                                <i class="fa-solid fa-check"></i>
                                <span>Resolve without debit</span>
                            </ButtonSpinner>
                        </footer>
                    </article>
                </li>
            </ul>
        </section>
        <section class="column g-2" aria-labelledby="recovery-heading">
            <h2 id="recovery-heading">Recovery</h2>
            <StatusBanner v-if="operationStatus" :status="operationStatus" class="p-4" />
            <ul v-else-if="reviews.data.value?.length" class="column g-2" aria-label="Unresolved local payment operations">
                <li v-for="operation in reviews.data.value" :key="operation.id">
                    <article class="box column g-2 p-3">
                        <header class="row wrap inline between g-2">
                            <div class="column g-1">
                                <h3>{{ operation.owner.name }}</h3>
                                <p>
                                    {{ operation.kind === "voluntary_refund" ? "Voluntary refund" : "Membership cancellation" }}
                                    · {{ operation.targetType === "checkout" ? "Checkout" : operation.targetType === "subscriptionInvoice" ? "Membership invoice" : "Membership" }}
                                </p>
                            </div>
                            <Tag type="warning" label="Needs review" />
                        </header>
                        <div class="row wrap g-1">
                            <Tag v-if="operation.kind === 'voluntary_refund'" type="link" :label="formatAs('currency', operation.amount / 100, operation.currency)" />
                            <Tag v-if="operation.kind === 'voluntary_refund'" type="secondary" :label="`Wallet: ${operation.owner.tokens.toLocaleString()} tokens`" />
                            <Tag v-if="operation.kind === 'voluntary_refund' && operation.tokenAmount > 0" type="info" :label="`Tokens: ${operation.tokenAmount.toLocaleString()}`" />
                            <Tag v-if="operation.reason" type="warning" :label="operationReasonLabel(operation.reason)" />
                            <Tag v-if="operation.kind === 'membership_cancellation' && operation.linkedRefundStatus" type="info" :label="`Invoice refund: ${operation.linkedRefundStatus.replace(/_/g, ' ')}`" />
                        </div>
                        <p v-if="operation.kind === 'voluntary_refund' && operation.providerPaymentId">
                            Payment: {{ operation.providerPaymentId }}
                        </p>
                        <p v-if="operation.kind === 'membership_cancellation' && operation.providerSubscriptionId">
                            Subscription: {{ operation.providerSubscriptionId }}
                        </p>
                        <p v-if="operation.providerResourceId">
                            Provider operation: {{ operation.providerResourceId }}
                        </p>
                        <p v-if="operation.kind === 'membership_cancellation'">
                            Cancellation: {{ operation.cancelAtPeriodEnd ? "end of paid period" : "immediate" }}.
                        </p>
                        <p v-if="operation.kind === 'voluntary_refund' && operation.tokenAmount > 0 && !operation.tokensReserved" class="box warning p-2" role="status">
                            Tokens were restored; do not confirm refund success.
                        </p>
                        <label v-if="operation.kind === 'voluntary_refund' && !operation.providerResourceId" class="field g-1">
                            <span>Verified provider Refund ID</span>
                            <input v-model="providerResourceIds[operation.id]" class="field" type="text" autocomplete="off">
                        </label>
                        <footer class="row wrap g-2">
                            <template v-if="operation.kind === 'voluntary_refund'">
                                <ButtonSpinner class="small primary" :loading="activeOperationId === operation.id" :disabled="!!activeOperationId || !canConfirmRefundSuccess(operation)" @click="resolveOperation(operation, 'provider_succeeded')">
                                    Confirm refund succeeded
                                </ButtonSpinner>
                                <ButtonSpinner class="small secondary" :loading="activeOperationId === operation.id" :disabled="!!activeOperationId" @click="resolveOperation(operation, 'provider_failed')">
                                    Confirm refund failed
                                </ButtonSpinner>
                                <ButtonSpinner class="small secondary" :loading="activeOperationId === operation.id" :disabled="!!activeOperationId" @click="resolveOperation(operation, 'provider_canceled')">
                                    Confirm refund canceled
                                </ButtonSpinner>
                            </template>
                            <ButtonSpinner v-else class="small primary" :loading="activeOperationId === operation.id" :disabled="!!activeOperationId || !canConfirmCancellation(operation)" @click="resolveOperation(operation, 'provider_succeeded')">
                                Confirm provider cancellation
                            </ButtonSpinner>
                            <ButtonSpinner class="small secondary" :loading="activeOperationId === operation.id" :disabled="!!activeOperationId" @click="resolveOperation(operation, 'no_action')">
                                No action; keep in review
                            </ButtonSpinner>
                        </footer>
                    </article>
                </li>
            </ul>
        </section>
    </article>
</template>
