<script setup lang="ts">
import type { Checkout, CheckoutMode, CheckoutRetryResult, CheckoutResumeResult } from "@@/shared/types/payments"
import { tokenPurchaseBaselineCanadianDollars } from "@@/shared/utils/tokenEconomy"
import { Duration } from "luxon"

const route = useRoute()
const hints = useHints()

const sandboxPrice = `CAD $${tokenPurchaseBaselineCanadianDollars.toFixed(2)}`
const monthlySandboxPrice = `${sandboxPrice} per month`

const selectedMode = ref<CheckoutMode>("payment")
const startingCheckout = ref<"payment" | "subscription" | null>(null)
const processingCheckoutId = ref<Checkout["id"]>()
const checkoutHistory = ref<Checkout[]>([])
const loadingCheckoutHistory = ref(false)
const checkoutHistoryLoadFailed = ref(false)

const checkoutMode = computed(() => {
    return route.query.mode === "payment" || route.query.mode === "subscription"
        ? route.query.mode
        : undefined
})

const checkoutSessionId = computed(() => {
    const sessionId = route.query.session_id
    const successReturn = route.query.checkout === "success" && checkoutMode.value
    return successReturn && typeof sessionId === "string" && sessionId.length > 0 ? sessionId : undefined
})

const returnedCheckout = computed(() => {
    const sessionId = checkoutSessionId.value
    if (!sessionId) return undefined
    return checkoutHistory.value.find(checkout => checkout.providerCheckoutId === sessionId)
})

const checkoutReturnMessage = computed(() => {
    if (route.query.checkout === "success" && checkoutMode.value) {
        if (!checkoutSessionId.value) {
            return "The Checkout return did not include a session ID, so its status cannot be matched to checkout history."
        }
        if (loadingCheckoutHistory.value) {
            return "Loading the stored sandbox Checkout status..."
        }
        if (checkoutHistoryLoadFailed.value) {
            return "Unable to load checkout history. No purchase or membership state was changed."
        }
        if (!returnedCheckout.value) {
            return "No matching sandbox Checkout was found in your history. No purchase or membership state was changed."
        }
        if (returnedCheckout.value.status === "complete") {
            if (returnedCheckout.value.mode === "payment") {
                return "A signature-verified Stripe event recorded the sandbox payment as complete. No purchase was recorded and no tokens were credited."
            }
            return "A signature-verified Stripe event recorded the subscription payment as complete. No membership entitlement was activated."
        }
        if (returnedCheckout.value.status === "expired") {
            return "The sandbox Checkout session expired. No tokens or membership entitlements were changed."
        }
        if (returnedCheckout.value.status === "failed") {
            return "The sandbox Checkout attempt failed. No purchase or membership state was changed."
        }
        return "Waiting for a signature-verified Stripe Checkout event. No tokens or membership entitlements were changed."
    }
    if (route.query.checkout === "cancelled" && route.query.mode === "payment") {
        return "One-time Checkout was cancelled. No purchase state was changed."
    }
    if (route.query.checkout === "cancelled" && route.query.mode === "subscription") {
        return "Subscription Checkout was cancelled. No membership state was changed."
    }
})

async function loadCheckoutHistory() {
    loadingCheckoutHistory.value = true
    checkoutHistoryLoadFailed.value = false
    try {
        checkoutHistory.value = await useApi<Checkout[]>("/api/developer/payments/checkout", { method: "GET" })
    }
    catch (error) {
        checkoutHistoryLoadFailed.value = true
        hints.addError("Unable to load previous sandbox checkouts.", error)
    }
    finally {
        loadingCheckoutHistory.value = false
    }
}

onMounted(() => {
    void loadCheckoutHistory()
})

async function startCheckout(mode: CheckoutMode) {
    if (startingCheckout.value) return

    startingCheckout.value = mode
    try {
        const checkout = await useApi<{ id: string, url: string }>("/api/developer/payments/checkout", {
            body: { mode },
        })
        await navigateTo(checkout.url, { external: true })
    }
    catch (error) {
        hints.addError("Unable to start the sandbox Checkout session.", error)
    }
    finally {
        startingCheckout.value = null
    }
}

async function resumeCheckout(checkout: Checkout) {
    if (processingCheckoutId.value) return

    processingCheckoutId.value = checkout.id
    try {
        const result = await useApi<CheckoutResumeResult>("/api/developer/payments/checkout/resume", {
            body: { checkoutId: checkout.id },
        })

        if (result.status === "redirect") {
            await navigateTo(result.url, { external: true })
            return
        }

        if (result.status === "complete") {
            await navigateTo({
                path: "/developer/payments",
                query: { checkout: "success", mode: result.mode, session_id: result.sessionId },
            })
            await loadCheckoutHistory()
        }
        else {
            await loadCheckoutHistory()
        }
    }
    catch (error) {
        hints.addError("Unable to resume the sandbox Checkout session.", error)
    }
    finally {
        processingCheckoutId.value = undefined
    }
}

async function retryCheckout(checkout: Checkout) {
    if (processingCheckoutId.value) return

    processingCheckoutId.value = checkout.id
    try {
        const result = await useApi<CheckoutRetryResult>("/api/developer/payments/checkout/retry", {
            body: { checkoutId: checkout.id },
        })
        await navigateTo(result.url, { external: true })
    }
    catch (error) {
        hints.addError("Unable to retry the sandbox Checkout session.", error)
    }
    finally {
        processingCheckoutId.value = undefined
    }
}

function checkoutTotal(checkout: Checkout) {
    return `${(checkout.total / 100).toFixed(2)} ${checkout.currency.toUpperCase()}`
}
</script>

<template>
    <article class="developer-payments content-width column g-2 p-4">
        <header class="row wrap inline between g-2">
            <h1>History</h1>
        </header>
         <section class="box column g-2 p-4" aria-labelledby="previous-checkouts-heading">
            <p v-if="loadingCheckoutHistory" role="status">Loading previous checkouts...</p>
            <p v-else-if="checkoutHistory.length === 0">No previous sandbox checkouts.</p>
            <ol v-else class="column g-2">
                <li v-for="checkout in checkoutHistory" :key="checkout.id">
                    <article class="box column g-2">
                        <header class="row wrap inline between g-2">
                            <strong>{{ checkout.mode === "payment" ? "One-time sandbox payment" : "Monthly sandbox subscription" }}</strong>
                            <span>{{ checkoutTotal(checkout) }}{{ checkout.mode === "subscription" ? " per month" : "" }}</span>
                        </header>
                        <div class="row fill-even g-1">
                            <Tag class="link capitalize" :label="checkout.status" />
                            <DurationTag :time="checkout.createdAt" />
                            <button v-if="checkout.status === 'open'" class="tag primary" type="button" :disabled="processingCheckoutId !== undefined" :aria-label="`Resume checkout ${checkout.id}`" @click="resumeCheckout(checkout)">
                                {{ processingCheckoutId === checkout.id ? "Preparing Checkout..." : "Resume" }}
                            </button>
                            <button v-else-if="checkout.status === 'expired' || checkout.status === 'failed'" class="tag primary" type="button" :disabled="processingCheckoutId !== undefined" :aria-label="`Retry checkout ${checkout.id}`" @click="retryCheckout(checkout)">
                                {{ processingCheckoutId === checkout.id ? "Preparing Checkout..." : "Retry" }}
                            </button>
                        </div>
                    </article>
                </li>
            </ol>
        </section>
        <aside>
            <h1>Products</h1>
        </aside>
        <section class="box column g-2 p-4" aria-labelledby="sandbox-cart-heading">
            <div class="column" role="radiogroup" aria-label="Sandbox checkout item">
                <label class="box row inline g-2 p-3">
                    <input v-model="selectedMode" type="radio" name="checkoutMode" value="payment" :disabled="startingCheckout !== null" />
                    <span class="row between f-1">
                        <strong>One-time sandbox payment</strong>
                        <span>{{ sandboxPrice }}</span>
                    </span>
                </label>
                <label class="box row inline g-2 p-3">
                    <input v-model="selectedMode" type="radio" name="checkoutMode" value="subscription" :disabled="startingCheckout !== null" />
                    <span class="row between f-1">
                        <strong>Monthly sandbox subscription</strong>
                        <span>{{ monthlySandboxPrice }}</span>
                    </span>
                </label>
            </div>
        </section>

        <h1>My Cart</h1>
        <section class="box column g-2 p-3" aria-labelledby="sandbox-cart-summary">
            <div class="row inline between border g-2 p-3">
                <strong>{{ selectedMode === "payment" ? "One-time sandbox payment" : "Monthly sandbox subscription" }}</strong>
                <span>{{ selectedMode === "payment" ? sandboxPrice : monthlySandboxPrice }}</span>
            </div>
            <button class="primary" type="button" :disabled="startingCheckout !== null" @click="startCheckout(selectedMode)">
                {{ startingCheckout ? "Starting..." : "Proceed to Checkout" }}
            </button>
        </section>
        <p v-if="checkoutReturnMessage" class="info p-3" role="status">{{ checkoutReturnMessage }}</p>
        <button v-if="checkoutSessionId && returnedCheckout?.status !== 'complete' && returnedCheckout?.status !== 'expired'" class="secondary" type="button" :disabled="loadingCheckoutHistory" @click="loadCheckoutHistory()">
            {{ loadingCheckoutHistory ? "Checking..." : checkoutHistoryLoadFailed ? "Retry status check" : "Check status again" }}
        </button>
        <p v-if="returnedCheckout?.status === 'complete'" class="text break">
            Verified checkout total: {{ checkoutTotal(returnedCheckout) }}
        </p>
        <p v-if="checkoutSessionId" class="text break">Checkout Session ID: <code>{{ checkoutSessionId }}</code></p>
    </article>
</template>
