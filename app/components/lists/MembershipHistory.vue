<script setup lang="ts">
import type { MembershipHistoryItem } from "@@/shared/types/requests"

const props = defineProps<{
    memberships: MembershipHistoryItem[]
    pending: boolean
    hasError: boolean
    processingPaymentOperationId?: string
}>()
const paymentTestClock = useRuntimeConfig().public.paymentTestClock

const emit = defineEmits<{
    (event: "refund-invoice", invoice: MembershipHistoryItem["invoices"][number]): void
    (event: "cancel-membership", membership: MembershipHistoryItem): void
}>()

const membershipHistoryStatus = computed(() => {
    if (props.pending) return { message: "Loading membership history...", color: "info", role: "status" }
    if (props.hasError) return { message: "Unable to load membership history.", color: "danger", role: "alert" }
})

const isProcessingPaymentOperation = computed(() => props.processingPaymentOperationId !== undefined)

function membershipStatusType(status: MembershipHistoryItem["status"]) {
    if (status === "active") return "positive"
    if (status === "overdue") return "warning"
    if (status === "pending") return "info"
    return "secondary"
}

function canRefundInvoice(invoice: MembershipHistoryItem["invoices"][number], membership: MembershipHistoryItem) {
    return membership.status === "active"
        && !membership.cancelAtExpiry
        && !membership.adjustments.some(adjustment => adjustment.kind === "membership_cancellation")
        && membership.latestInvoiceId === invoice.id
        && invoice.status === "paid"
        && !invoice.adjustments?.some(adjustment => adjustment.kind === "voluntary_refund" || adjustment.kind === "provider_adjustment")
        && isWithinRefundWindow(invoice.paidAt, paymentTestClock)
}

const membershipRows = computed(() => {
    return props.memberships.map((membership) => {
        const cancellation = membership.adjustments.find(adjustment => adjustment.kind === "membership_cancellation")
        const invoices = membership.invoices.map(invoice => ({
            ...invoice,
            refund: invoice.adjustments?.find(adjustment => adjustment.kind === "voluntary_refund"),
            canRefund: canRefundInvoice(invoice, membership),
            isRefunding: props.processingPaymentOperationId === invoice.id,
        }))
        return {
            ...membership,
            cancellation,
            canCancel: (membership.status === "active" || membership.status === "overdue")
                && !membership.cancelAtExpiry
                && !cancellation,
            isCanceling: props.processingPaymentOperationId === membership.id,
            invoices,
            refundableInvoice: invoices.find(invoice => invoice.canRefund),
        }
    })
})
</script>

<template>
    <section v-if="memberships.length || membershipHistoryStatus" class="column g-2" aria-label="Membership history">
        <StatusBanner v-if="membershipHistoryStatus" :status="membershipHistoryStatus" class="p-4" />
        <article v-for="membership in membershipRows" :key="membership.id" class="box column g-2 p-3">
            <h3>Membership</h3>
            <header class="row g-1">
                <Tag class="info f-1" :label="membership.offer.name" />
                <Tag class="link capitalize" :label="`${membership.offer.interval}ly`" />
                <Tag class="link" :label="formatAs('currency', membership.offer.price / 100, membership.currency)" />
                <Tag class="capitalize" :type="membershipStatusType(membership.status)" :label="membership.status" />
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
            <p v-if="membership.cancellation && membership.cancellation.status !== 'completed'" class="box warning p-2" role="status">
                Cancellation request: {{ membership.cancellation.status.replace(/_/g, " ") }}. Contact an administrator if it remains unresolved.
            </p>
            <footer v-if="membership.canCancel" class="row fill wrap g-2">
                <ButtonSpinner class="small secondary" type="button" :loading="membership.isCanceling" :disabled="isProcessingPaymentOperation" :aria-label="`Cancel at period end ${membership.id}`" @click="emit('cancel-membership', membership)">
                    Cancel
                </ButtonSpinner>
                <ButtonSpinner v-if="membership.refundableInvoice" class="small secondary" type="button" :loading="membership.refundableInvoice.isRefunding" :disabled="isProcessingPaymentOperation" :aria-label="`Refund invoice and cancel membership ${membership.refundableInvoice.id}`" @click="emit('refund-invoice', membership.refundableInvoice)">
                    Refund
                </ButtonSpinner>
            </footer>
            <section v-if="membership.invoices.length" class="pt-3">
                <ul class="column g-1" aria-label="Membership invoice history">
                    <li v-for="invoice in membership.invoices" :key="invoice.id" class="box column g-1">
                        <div class="row g-1">
                            <Tag v-if="invoice.refund" class="warning capitalize" width="6rem" :label="`refund ${invoice.refund.status.replace(/_/g, ' ')}`" />
                            <Tag :type="invoice.status === 'paid' ? 'positive' : invoice.status === 'failed' ? 'warning' : 'secondary'" class="capitalize" :label="invoice.status" />
                            <Tag class="link" :label="formatAs('currency', invoice.amount / 100, invoice.currency)" />
                            <Tag v-if="invoice.paidAt" class="info f-1" :label="formatAs('datetime', invoice.paidAt)" />
                            <Tag v-if="invoice.paidAt" class="info f-1" :label="`Ends ${formatAs('datetime', invoice.periodEnd)}`" />
                        </div>
                    </li>
                </ul>
            </section>
        </article>
    </section>
</template>
