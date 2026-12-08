<script setup lang="ts">
import type { PaymentSession, ProductCatalog, TokenPackageOffer } from "@@/shared/types/payments"
import { useTokens } from "@@/shared/utils/tokens"

const cart = useCart()
const hints = useHints()
const session = getSession()
const tokens = useTokens(session)
const settings = useSettings()
const startingCheckout = ref(false)

const { data: offerData, pending, error, refresh } = await useDatasource<ProductCatalog<TokenPackageOffer>>("/api/store/products")
const offers = computed(() => offerData.value?.offers ?? [])
const currency = computed(() => offerData.value?.currency ?? "cad")
const cartLines = computed(() => cart.items.value.map(item => ({
    item,
    offer: offers.value.find(candidate => candidate.id === item.product),
})))

const unavailableItems = computed(() => cartLines.value.some(line => !line.offer))
const cartTokens = computed(() => cartLines.value.reduce((total, line) => total + (line.offer?.fulfillment.tokens ?? 0) * line.item.quantity, 0))
const cartPrice = computed(() => cartLines.value.reduce((total, line) => total + (line.offer?.price ?? 0) * line.item.quantity, 0))
const canCheckout = computed(() => cartLines.value.length > 0
    && !pending.value
    && !error.value
    && !unavailableItems.value
    && settings.app.payments.checkout.enabled
    && tokens.canReceiveTokens(cartTokens.value)
    && !startingCheckout.value)

async function startCheckout() {
    if (!canCheckout.value) return

    startingCheckout.value = true
    try {
        const checkout = await useApi<PaymentSession>("/api/store/checkout", {
            body: { items: cart.items.value },
        })
        if (!checkout.id || !checkout.url) {
            throw new Error("Checkout did not return a usable hosted URL.")
        }

        cart.clear()
        await navigateTo(checkout.url, { external: true })
    }
    catch (error) {
        hints.addError("Unable to start token checkout.", error)
    }
    finally {
        startingCheckout.value = false
    }
}
</script>

<template>
    <article class="content-width column g-2 p-4">
        <header class="row wrap inline between g-2">
            <h1>Your Cart</h1>
            <ButtonSpinner class="primary" :loading="pending" @click="refresh()">
                <i class="fa-solid fa-rotate"></i>
                <span>Refresh</span>
            </ButtonSpinner>
        </header>
        <p v-if="pending" class="box info p-4" role="status">Loading token packages...</p>
        <section v-else-if="error" class="box empty-state" role="alert">
            <p>Unable to load current token package details. Refresh to try again.</p>
        </section>
        <section v-if="!pending && !error && cartLines.length === 0" class="box empty-state" aria-live="polite">
            <p>Your cart is empty.</p>
        </section>
        <template v-else>
            <ul class="cart-items box column g-2 p-3" aria-label="Cart items">
                <li v-for="line in cartLines" :key="line.item.product" class="row wrap inline between g-2 p-3">
                    <div class="column g-1">
                        <strong>{{ line.offer?.name ?? line.item.product }}</strong>
                        <span v-if="line.offer">{{ formatAs('currency', line.offer.price / 100, currency) }} each</span>
                        <span v-else-if="pending" role="status">Loading offer details...</span>
                        <span v-else-if="error" role="alert">Offer details are unavailable. Refresh before checkout.</span>
                        <span v-else class="negative">This offer is no longer available. Remove it to continue.</span>
                    </div>
                    <div class="row inline g-2">
                        <button class="tag secondary" type="button" :aria-label="`Decrease quantity of ${line.offer?.name ?? line.item.product}`" :disabled="startingCheckout || line.item.quantity <= 1" @click="cart.setQuantity(line.item.product, line.item.quantity - 1)">−</button>
                        <span>Quantity: {{ line.item.quantity }}</span>
                        <button class="tag secondary" type="button" :aria-label="`Increase quantity of ${line.offer?.name ?? line.item.product}`" :disabled="startingCheckout || unavailableItems || !line.offer || !tokens.canReceiveTokens(cartTokens + line.offer.fulfillment.tokens)" @click="cart.setQuantity(line.item.product, line.item.quantity + 1)">+</button>
                        <button class="tag negative" type="button" :disabled="startingCheckout" :aria-label="`Remove ${line.offer?.name ?? line.item.product} from cart`" @click="cart.remove(line.item.product)">Remove</button>
                    </div>
                    <strong v-if="line.offer">{{ formatAs('currency', line.offer.price * line.item.quantity / 100, currency) }}</strong>
                </li>
            </ul>
            <section class="box column g-2 p-4" aria-label="Checkout summary">
                <p v-if="!pending && !error && !unavailableItems" class="row inline between">
                    <strong>Total</strong>
                    <strong>{{ formatAs('currency', cartPrice / 100, currency) }}</strong>
                </p>
                <p v-if="!pending && !error && !unavailableItems">{{ cartTokens.toLocaleString() }} tokens in this cart.</p>
                <p v-else-if="!pending && !error && unavailableItems" class="negative" role="alert">Cart totals are unavailable until you remove offers that are no longer available.</p>
                <p v-if="!unavailableItems && !tokens.canReceiveTokens(cartTokens)" class="negative" role="alert">This cart exceeds your current token wallet capacity.</p>
                <ButtonSpinner class="primary" type="button" :loading="startingCheckout" :disabled="!canCheckout" @click="startCheckout">
                    <i class="fa-solid fa-lock"></i>
                    <span>{{ startingCheckout ? "Starting Checkout..." : "Proceed to Checkout" }}</span>
                </ButtonSpinner>
            </section>
        </template>
        <p v-if="!settings.app.payments.checkout.enabled" class="box info p-4" role="status">Token purchases are currently unavailable. Your cart will be kept for later.</p>
        <p v-if="unavailableItems && !pending && !error" class="box info p-4" role="alert">Remove unavailable offers before continuing to checkout.</p>
    </article>
</template>
