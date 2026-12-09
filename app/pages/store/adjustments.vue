<script setup lang="ts">
import type { PaymentAdjustmentReview } from "@@/shared/types/payments"

const hints = useHints()
const { data: reviews, pending, error, refresh } = await useAuthenticatedDatasource<PaymentAdjustmentReview[]>("/api/admin/payments/adjustments")
const activeAdjustment = ref<string>()

function reasonLabel(reason: PaymentAdjustmentReview["reason"]) {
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
        await refresh()
    }
    catch (error: any) {
        hints.addError(error.message, error)
    }
    finally {
        activeAdjustment.value = undefined
    }
}
</script>

<template>
    <article class="content-width column g-3 p-4">
        <header class="row wrap inline between g-2">
            <h1>Adjustments</h1>
            <ButtonSpinner class="primary" :loading="pending" @click="refresh()">
                <i class="fa-solid fa-rotate"></i>
                <span>Refresh</span>
            </ButtonSpinner>
        </header>
        <p v-if="pending" class="box info p-4" role="status">Loading adjustments...</p>
        <section v-else-if="error" class="box empty-state" role="alert">
            <p>Unable to load adjustments.</p>
        </section>
        <section v-else-if="reviews?.length" class="column g-2" aria-label="Adjustments awaiting review">
            <article v-for="review in reviews" :key="review.id" class="box column g-2 p-3">
                <header class="row wrap inline between g-2">
                    <div class="column g-1">
                        <h2>{{ review.owner.name }}</h2>
                        <p>{{ review.targetType === "checkout" ? "Token purchase" : "Membership invoice" }} · {{ review.kind }}</p>
                    </div>
                    <Tag type="warning" label="Needs review" />
                </header>
                <div class="row wrap g-1">
                    <Tag type="link" :label="formatAs('currency', review.amount / 100, review.currency)" />
                    <Tag type="secondary" :label="`Wallet: ${review.owner.tokens.toLocaleString()} tokens`" />
                    <Tag type="info" :label="`Credited: ${review.creditedTokens.toLocaleString()} tokens`" />
                    <Tag v-if="review.pendingTokens > 0" type="warning" :label="`Pending: ${review.pendingTokens.toLocaleString()} tokens`" />
                    <Tag type="secondary" :label="reasonLabel(review.reason)" />
                </div>
                <p>Provider target: {{ review.target }}</p>
                <details>
                    <summary>Provider event IDs</summary>
                    <ul class="column g-1">
                        <li v-for="eventId in review.eventIds" :key="eventId">{{ eventId }}</li>
                    </ul>
                </details>
                <p v-if="review.creditedTokens > review.owner.tokens" class="box warning p-2" role="status">
                    The wallet cannot cover the full credited amount. Resolve without a debit or wait for the owner to receive more tokens.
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
        </section>
        <section v-else-if="reviews" class="box empty-state" aria-live="polite">
            <p>No provider payment adjustments are awaiting review.</p>
        </section>
    </article>
</template>
