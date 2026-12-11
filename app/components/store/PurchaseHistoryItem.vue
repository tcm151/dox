<script setup lang="ts">
import type { CheckoutPurchaseHistoryItem } from "@@/shared/types/requests"

const props = defineProps<{
    checkout: CheckoutPurchaseHistoryItem
    canRefund: boolean
    showPendingTokenCredit: boolean
    isCancellationPending: boolean
    processingCheckoutId?: CheckoutPurchaseHistoryItem["id"]
    processingPaymentOperationId?: string
}>()

const emit = defineEmits<{
    (event: "refund", checkout: CheckoutPurchaseHistoryItem): void
    (event: "resume", checkout: CheckoutPurchaseHistoryItem): void
    (event: "cancel", checkout: CheckoutPurchaseHistoryItem): void
    (event: "retry", checkout: CheckoutPurchaseHistoryItem): void
}>()

const canResume = computed(() => props.checkout.status === "open" && !props.isCancellationPending)
const canCancel = computed(() => props.checkout.status === "open" && !props.isCancellationPending)
const canRetry = computed(() => props.checkout.status === "failed")
const isRefunding = computed(() => props.processingPaymentOperationId === props.checkout.id)
const isPreparingCheckout = computed(() => props.processingCheckoutId === props.checkout.id)
const isCancelling = isPreparingCheckout
const isProcessingCheckout = computed(() => props.processingCheckoutId !== undefined)
const isProcessingPaymentOperation = computed(() => props.processingPaymentOperationId !== undefined)

function refundLabel(status?: string) {
    if (status === "completed") return "refunded"
    else return status
}
</script>

<template>
    <li class="purchase column g-1">
        <div class="purchase-info row wrap inline between g-1">
            <Tag v-if="props.checkout.refundStatus" class="warning capitalize" width="6rem" :label="refundLabel(props.checkout.refundStatus)" />
            <Tag v-if="props.showPendingTokenCredit" class="warning capitalize" label="credit pending" />
            <Tag v-else class="info capitalize" width="6rem" :label="props.checkout.status" />
            <Tag class="secondary f-1 b-0">
                {{ props.checkout.items.map(item => `${item.name} × ${item.quantity}`).join(", ") }}
            </Tag>
            <Tag class="link" width="6rem" :label="formatAs('currency', props.checkout.total / 100, props.checkout.currency)" />
            <DurationTag width="4rem" :time="props.checkout.createdAt" />
        </div>
        <p v-if="props.isCancellationPending" class="box info p-2" role="status">
            Waiting for the signed provider event to update this Checkout.
        </p>
        <div v-if="props.canRefund || canResume || canCancel || canRetry" class="purchase-actions row wrap end g-1">
            <ButtonSpinner v-if="props.canRefund" class="tag primary f-1 b-0" type="button" :loading="isRefunding" :disabled="isProcessingPaymentOperation" :aria-label="`Request refund for ${props.checkout.id}`" @click="emit('refund', props.checkout)">
                Refund
            </ButtonSpinner>
            <ButtonSpinner v-if="canResume" class="tag primary f-1 b-0" type="button" :loading="isPreparingCheckout" :disabled="isProcessingCheckout" :aria-label="`Resume checkout ${props.checkout.id}`" @click="emit('resume', props.checkout)">
                {{ isPreparingCheckout ? "Preparing Checkout..." : "Resume" }}
            </ButtonSpinner>
            <ButtonSpinner v-if="canCancel" class="tag primary f-1 b-0" type="button" :loading="isCancelling" :disabled="isProcessingCheckout" :aria-label="`Cancel checkout ${props.checkout.id}`" @click="emit('cancel', props.checkout)">
                {{ isCancelling ? "Canceling Checkout..." : "Cancel" }}
            </ButtonSpinner>
            <ButtonSpinner v-if="canRetry" class="tag primary f-1 b-0" type="button" :loading="isPreparingCheckout" :disabled="isProcessingCheckout" :aria-label="`Retry checkout ${props.checkout.id}`" @click="emit('retry', props.checkout)">
                {{ isPreparingCheckout ? "Preparing Checkout..." : "Retry" }}
            </ButtonSpinner>
        </div>
    </li>
</template>
