<script setup lang="ts">
import type { PaymentSession, TokenPackage } from "@@/shared/types/payments"
import type { ProductCatalog } from "@@/shared/types/requests"
import { useTokens } from "@@/shared/utils/tokens"

const cart = useCart()
const hints = useHints()
const session = getSession()
const tokens = useTokens(session)
const settings = useSettings()
const startingCheckout = ref(false)

const { data: offerData, pending, error, refresh } = await useDatasource<ProductCatalog<TokenPackage>>("/api/store/products")
const offers = computed(() => offerData.value?.offers ?? [])
const currency = computed(() => offerData.value?.currency ?? "cad")
const cartLines = computed(() => cart.items.value.map(item => ({
    item,
    offer: offers.value.find(candidate => candidate.id === item.product),
})))
const cartStatus = computed(() => {
    if (pending.value) return { message: "Loading token packages...", color: "info", role: "status" }
    if (error.value) return { message: "Unable to load current token package details. Refresh to try again.", color: "danger", role: "alert" }
    if (!cartLines.value.length) return { message: "Your cart is empty.", color: "empty-state", role: "status" }
})

const unavailableItems = computed(() => cartLines.value.some(line => !line.offer))
const cartTokens = computed(() => cartLines.value.reduce((total, line) => total + (line.offer?.fulfillment.tokens ?? 0) * line.item.quantity, 0))
const cartPrice = computed(() => cartLines.value.reduce((total, line) => total + (line.offer?.price ?? 0) * line.item.quantity, 0))
const cartLineControls = computed(() => cartLines.value.map(line => ({
    ...line,
    canDecreaseQuantity: !startingCheckout.value && line.item.quantity > 1,
    canIncreaseQuantity: !startingCheckout.value
        && !unavailableItems.value
        && !!line.offer
        && tokens.canReceiveTokens(cartTokens.value + line.offer.fulfillment.tokens),
})))
const canShowCartSummary = computed(() => !pending.value && !error.value && !unavailableItems.value)
const cartOfferStatus = computed(() => {
    if (pending.value) return { message: "Loading offer details...", color: "info", role: "status" }
    if (error.value) return { message: "Offer details are unavailable. Refresh before checkout.", color: "danger", role: "alert" }
    return { message: "This offer is no longer available. Remove it to continue.", color: "danger", role: "alert" }
})
const cartSummaryStatus = computed(() => {
    if (!pending.value && !error.value && unavailableItems.value) {
        return { message: "Cart totals are unavailable until you remove offers that are no longer available.", color: "danger", role: "alert" }
    }
    if (!unavailableItems.value && !tokens.canReceiveTokens(cartTokens.value)) {
        return { message: "This cart exceeds your current token wallet capacity.", color: "danger", role: "alert" }
    }
})
const checkoutUnavailableStatus = computed(() => !settings.canPurchaseTokens
    ? { message: "Token purchases are currently unavailable. Your cart will be kept for later.", color: "info", role: "status" }
    : undefined)
const canCheckout = computed(() => cartLines.value.length > 0
    && !pending.value
    && !error.value
    && !unavailableItems.value
    && settings.canPurchaseTokens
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
        <StatusBanner v-if="cartStatus" :status="cartStatus" class="p-4" />
        <template v-if="pending || error || cartLines.length">
            <ul class="cart-items box column g-2 p-3" aria-label="Cart items">
                <li v-for="line in cartLineControls" :key="line.item.product" class="row wrap inline between g-2 p-3">
                    <div class="column g-1">
                        <strong>{{ line.offer?.name ?? line.item.product }}</strong>
                        <span v-if="line.offer">{{ formatAs('currency', line.offer.price / 100, currency) }} each</span>
                        <span v-else :class="cartOfferStatus.color" :role="cartOfferStatus.role">{{ cartOfferStatus.message }}</span>
                    </div>
                    <div class="row inline g-2">
                        <button class="tag secondary" type="button" :aria-label="`Decrease quantity of ${line.offer?.name ?? line.item.product}`" :disabled="!line.canDecreaseQuantity" @click="cart.setQuantity(line.item.product, line.item.quantity - 1)">−</button>
                        <span>Quantity: {{ line.item.quantity }}</span>
                        <button class="tag secondary" type="button" :aria-label="`Increase quantity of ${line.offer?.name ?? line.item.product}`" :disabled="!line.canIncreaseQuantity" @click="cart.setQuantity(line.item.product, line.item.quantity + 1)">+</button>
                        <button class="tag negative" type="button" :disabled="startingCheckout" :aria-label="`Remove ${line.offer?.name ?? line.item.product} from cart`" @click="cart.remove(line.item.product)">Remove</button>
                    </div>
                    <strong v-if="line.offer">{{ formatAs('currency', line.offer.price * line.item.quantity / 100, currency) }}</strong>
                </li>
            </ul>
            <section class="box column g-2 p-4" aria-label="Checkout summary">
                <p v-if="canShowCartSummary" class="row inline between">
                    <strong>Total</strong>
                    <strong>{{ formatAs('currency', cartPrice / 100, currency) }}</strong>
                </p>
                <p v-if="canShowCartSummary">
                    {{ cartTokens.toLocaleString() }} tokens in this cart.
                </p>
                <StatusBanner v-if="cartSummaryStatus" :status="cartSummaryStatus" class="p-2" />
                <ButtonSpinner class="primary" type="button" :loading="startingCheckout" :disabled="!canCheckout" @click="startCheckout">
                    <i class="fa-solid fa-credit-card"></i>
                    <span>{{ startingCheckout ? "Starting Checkout..." : "Proceed to Checkout" }}</span>
                </ButtonSpinner>
            </section>
        </template>
        <StatusBanner v-if="checkoutUnavailableStatus" :status="checkoutUnavailableStatus" class="p-4" />
    </article>
</template>
