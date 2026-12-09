<script setup lang="ts">
import type { MembershipOffer, PaymentSession, ProductCatalog } from "@@/shared/types/payments"

const hints = useHints()
const settings = useSettings()
const startingCheckout = ref<string>()
const { data: catalog, pending, error, refresh } = await useDatasource<ProductCatalog<MembershipOffer>>("/api/store/subscriptions")

const offers = computed(() => catalog.value?.offers ?? [])
const currency = computed(() => catalog.value?.currency ?? "cad")
const checkoutEnabled = computed(() => settings.app.payments.checkout.enabled)

async function startCheckout(offer: MembershipOffer) {
    if (!checkoutEnabled.value || startingCheckout.value) return

    startingCheckout.value = offer.id
    try {
        const checkout = await useApi<PaymentSession>("/api/store/subscriptions/checkout", {
            body: { product: offer.id },
        })
        if (!checkout.id || !checkout.url) {
            throw new Error("Checkout did not return a usable hosted URL.")
        }

        await navigateTo(checkout.url, { external: true })
    }
    catch (error) {
        hints.addError("Unable to start membership checkout.", error)
    }
    finally {
        startingCheckout.value = undefined
    }
}
</script>

<template>
    <article class="content-width column g-2 p-4">
        <header class="row wrap inline between g-2">
            <h1>Membership</h1>
            <ButtonSpinner class="primary" :loading="pending" @click="refresh()">
                <i class="fa-solid fa-rotate"></i>
                <span>Refresh</span>
            </ButtonSpinner>
        </header>
        <p class="box info p-4">
            Checkout completion alone does not establish membership status or grant token stipends. Verified subscription and invoice events determine membership status and benefits.
        </p>
        <p v-if="!checkoutEnabled" class="box info p-4" role="status">Membership checkout is currently unavailable.</p>
        <p v-else-if="pending" class="box info p-4" role="status">Loading membership offers...</p>
        <section v-else-if="error" class="box empty-state" role="alert">
            <p>Unable to load membership offers.</p>
        </section>
        <ul v-else-if="offers.length" class="box column g-2 p-4" aria-label="Membership offers">
            <li v-for="offer in offers" :key="offer.id" class="row wrap inline between g-2">
                <div class="column g-1">
                    <strong>{{ offer.name }}</strong>
                    <span>Tier: {{ offer.fulfillment.tier }}</span>
                    <span>{{ formatAs("currency", offer.price / 100, currency) }} per {{ offer.billing.interval }}</span>
                </div>
                <ButtonSpinner class="primary" :loading="startingCheckout === offer.id" :disabled="!!startingCheckout" @click="startCheckout(offer)">
                    <i class="fa-solid fa-lock"></i>
                    <span>Continue to Checkout</span>
                </ButtonSpinner>
            </li>
        </ul>
        <section v-else-if="checkoutEnabled" class="box empty-state" aria-live="polite">
            <p>No membership offers are currently available.</p>
        </section>
    </article>
</template>
