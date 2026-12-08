<script setup lang="ts">
import type { Checkout, CheckoutResult } from "@@/shared/types/payments"

const route = useRoute()
const hints = useHints()
const session = getSession()
const settings = useSettings()

const { data: purchases, pending, error, refresh } = await useAuthenticatedDatasource<Checkout[]>("/api/store/purchases")

const processingCheckoutId = ref<Checkout["id"]>()
const checkoutHistory = computed(() => purchases.value ?? [])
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
        if (!returnedCheckout.value) return "No matching Checkout was found in your purchase history. No tokens were credited."
        if (returnedCheckout.value.status === "complete") {
            return returnedCheckout.value.items.some(item => item.status === "pending")
                ? "Stripe verified the payment. Token credit is pending until your wallet has capacity."
                : returnedCheckout.value.items.some(item => item.status === "fulfilled")
                    ? "Stripe verified the payment and the tokens were credited."
                    : "Stripe verified the payment, but no token item was fulfilled. Contact support."
        }
        if (returnedCheckout.value.status === "expired") return "The Checkout session expired. No tokens were credited."
        if (returnedCheckout.value.status === "failed") return "The Checkout attempt failed. No tokens were credited."
        return "Waiting for a signature-verified Stripe payment event. No tokens were credited."
    }
    if (route.query.checkout === "cancelled") return "Checkout was cancelled. No tokens were credited."
})

async function loadCheckoutHistory() {
    await refresh()
    if (returnedCheckout.value?.status === "complete" && returnedCheckout.value.items.some(item => item.status === "fulfilled")) {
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
            <ButtonSpinner class="primary" :loading="pending" @click="refresh()">
                <i class="fa-solid fa-rotate"></i>
                <span>Refresh</span>
            </ButtonSpinner>
        </header>
        <p v-if="checkoutReturnMessage" class="box info p-4" role="status">{{ checkoutReturnMessage }}</p>
        <ButtonSpinner v-if="checkoutSessionId && returnedCheckout?.status !== 'complete'" class="secondary" type="button" :loading="pending" @click="loadCheckoutHistory">
            {{ pending ? "Checking..." : error ? "Retry status check" : "Check payment status" }}
        </ButtonSpinner>
        <section class="column g-2" aria-labelledby="purchase-history-heading">
            <h2 id="purchase-history-heading">Token purchases</h2>
            <p v-if="pending" class="box info p-4" role="status">Loading purchases...</p>
            <section v-else-if="error" class="box empty-state" role="alert">
                <p>Unable to load token purchases.</p>
            </section>
            <section v-else-if="checkoutHistory.length === 0" class="box empty-state" aria-live="polite">
                <p>No token purchases yet.</p>
            </section>
            <ol v-else class="box column g-2 p-3">
                <li v-for="checkout in checkoutHistory" :key="checkout.id" class="row wrap inline between g-2">
                    <span>{{ checkout.items.map(item => `${item.name} × ${item.quantity}`).join(", ") }}</span>
                    <span>{{ (checkout.total / 100).toFixed(2) }} {{ checkout.currency.toUpperCase() }}</span>
                    <Tag class="capitalize" :label="checkout.status" />
                    <Tag v-if="checkout.status === 'complete' && checkout.items.some(item => item.status === 'pending')" class="warning" label="credit pending" />
                    <ButtonSpinner v-if="settings.app.payments.checkout.enabled && checkout.status === 'open'" class="tag primary" type="button" :loading="processingCheckoutId === checkout.id" :disabled="processingCheckoutId !== undefined" :aria-label="`Resume checkout ${checkout.id}`" @click="resumeCheckout(checkout)">
                        {{ processingCheckoutId === checkout.id ? "Preparing Checkout..." : "Resume" }}
                    </ButtonSpinner>
                    <ButtonSpinner v-else-if="settings.app.payments.checkout.enabled && (checkout.status === 'expired' || checkout.status === 'failed')" class="tag primary" type="button" :loading="processingCheckoutId === checkout.id" :disabled="processingCheckoutId !== undefined" :aria-label="`Retry checkout ${checkout.id}`" @click="retryCheckout(checkout)">
                        {{ processingCheckoutId === checkout.id ? "Preparing Checkout..." : "Retry" }}
                    </ButtonSpinner>
                </li>
            </ol>
        </section>
    </article>
</template>
