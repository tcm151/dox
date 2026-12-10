<script setup lang="ts">
import type { PaymentOperationRecovery, PaymentOperationResolution } from "@@/shared/types/payments"
import { extractId } from "@@/shared/utils/records"

const hints = useHints()
const { data: operations, pending, error, refresh } = await useAuthenticatedDatasource<PaymentOperationRecovery[]>("/api/admin/payments/operations")
const activeOperationId = ref<string>()
const providerResourceIds = ref<Record<string, string>>({})

function reasonLabel(reason: PaymentOperationRecovery["reason"]) {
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
        await refresh()
    }
    catch (error) {
        hints.addError("The operation was recorded, but the recovery list could not be refreshed.", error)
        return
    }

    if (outcome === "no_action") {
        hints.addMessage("The operation remains in review; no wallet or membership state was changed.")
    }
    else if (operations.value?.some(item => item.id === operation.id)) {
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
            <div class="column g-1">
                <h1>Recovery</h1>
            </div>
            <ButtonSpinner class="primary" :loading="pending" @click="refresh()">
                <i class="fa-solid fa-rotate"></i>
                <span>Refresh</span>
            </ButtonSpinner>
        </header>
        <aside class="box info p-4">
                <p>Verify the provider state manually before confirming an outcome. This page never contacts the provider.</p>
        </aside>
        <p v-if="pending" class="box info p-4" role="status">Loading local payment operations...</p>
        <section v-else-if="error" class="box empty-state" role="alert">
            <p>Unable to load payment operations requiring recovery.</p>
        </section>
        <section v-else-if="operations?.length" class="column g-2" aria-label="Unresolved local payment operations">
            <article v-for="operation in operations" :key="operation.id" class="box column g-2 p-3">
                <header class="row wrap inline between g-2">
                    <div class="column g-1">
                        <h2>{{ operation.owner.name }}</h2>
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
                    <Tag v-if="operation.reason" type="warning" :label="reasonLabel(operation.reason)" />
                    <Tag v-if="operation.kind === 'membership_cancellation' && operation.linkedRefundStatus" type="info" :label="`Invoice refund: ${operation.linkedRefundStatus.replace(/_/g, ' ')}`" />
                </div>
                <p v-if="operation.kind === 'voluntary_refund' && operation.providerPaymentId">Payment: {{ operation.providerPaymentId }}</p>
                <p v-if="operation.kind === 'membership_cancellation' && operation.providerSubscriptionId">Subscription: {{ operation.providerSubscriptionId }}</p>
                <p v-if="operation.providerResourceId">Provider operation: {{ operation.providerResourceId }}</p>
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
        </section>
        <section v-else-if="operations" class="box empty-state" aria-live="polite">
            <p>No unresolved local payment operations require recovery.</p>
        </section>
    </article>
</template>
