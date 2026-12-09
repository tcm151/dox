<script setup lang="ts">
import type { ProductCatalog, TokenPackageOffer } from "@@/shared/types/payments"
import { useTokens } from "@@/shared/utils/tokens"

const cart = useCart()
const hints = useHints()
const session = getSession()
const tokens = useTokens(session)
const settings = useSettings()

const { public: { baseUrl } } = useRuntimeConfig()

const loading = ref(false)
const referralCode = ref("")

const { data: offerData, pending, error, refresh } = await useDatasource<ProductCatalog<TokenPackageOffer>>("/api/store/products")

const offers = computed(() => offerData.value?.offers ?? [])
const currency = computed(() => offerData.value?.currency ?? "cad")
const hasOffers = computed(() => offers.value.length > 0)
const checkoutEnabled = computed(() => settings.canPurchaseTokens)
const tokenProductsEnabled = computed(() => settings.canViewTokenOffers)
const hasUnavailableCartItems = computed(() => cart.items.value.some(item => !offers.value.some(offer => offer.id === item.product)))

const cartTokenTotal = computed(() => cart.items.value.reduce((total, item) => {
    const offer = offers.value.find(candidate => candidate.id === item.product)
    return total + (offer?.fulfillment.tokens ?? 0) * item.quantity
}, 0))

const allOffersAtCapacity = computed(() => hasOffers.value && offers.value.every(offer => !tokens.canReceiveTokens(cartTokenTotal.value + offer.fulfillment.tokens)))

function canAddProduct(offer: TokenPackageOffer) {
    return !hasUnavailableCartItems.value && tokens.canReceiveTokens(cartTokenTotal.value + offer.fulfillment.tokens)
}

function addProduct(offer: TokenPackageOffer) {
    if (!canAddProduct(offer)) return

    cart.add(offer.id)
    hints.addSuccess(`${offer.name} added to your cart.`)
}

async function copyReferralLink() {
    const referralLink = `${baseUrl}/register?referral=${extractId(session.user.id)}`
    try {
        await navigator.clipboard.writeText(referralLink)
        hints.addSuccess("Copied link to clipboard.")
        hints.addMessage(`Share with a friend to earn ${tokens.referralReward} free tokens when they create their account.`)
    }
    catch (error) {
        hints.addError("Unable to copy referral link.", error)
    }
}

async function redeemReferral() {
    const code = referralCode.value.trim()
    if (!code) {
        hints.addWarning("Enter a referral code.")
        return
    }

    try {
        loading.value = true
        const result = await useApi<string>("/api/profile/referral", {
            body: { referral: code },
        })
        if (result === "claimed") {
            await session.refreshProfile()
            hints.addSuccess(`Referral redeemed. ${tokens.referralReward} tokens were added.`)
            referralCode.value = ""
        }
        else {
            hints.addWarning("A referral has already been redeemed for this account.")
        }
    }
    catch (error) {
        hints.addError(readHttpError(error).message ?? "Unable to redeem this referral.", error)
    }
    finally {
        loading.value = false
    }
}
</script>

<template>
    <article class="offers-page content-width column g-2 p-4">
        <header class="row wrap inline between g-2">
            <h1>Store</h1>
            <div class="row g-2">
                <!-- <button class="link" type="button">
                    <i class="fa-solid fa-cube"></i>
                    <span>{{ session.user.tokens }}</span>
                </button> -->
                <ButtonSpinner v-if="checkoutEnabled" class="primary" :loading="pending" @click="refresh()">
                    <i class="fa-solid fa-rotate"></i>
                    <span>Refresh</span>
                </ButtonSpinner>
            </div>
        </header>
        <section class="welcome box column g-2 p-5 text break">
            <div class="row between">
                <h2>Tokens</h2>
                <ClientOnly>
                    <p>You currently have <strong>{{ session.user.tokens }}</strong> tokens.</p>
                    <template #fallback>
                        <p>You currently have <strong>0</strong> tokens.</p>
                    </template>
                </ClientOnly>
            </div>
            <!-- <p v-if="checkoutEnabled">
                You can buy additional tokens here. You need tokens to upload images and award posts. You start with some tokens for free, and can gain more by referring new users.
            </p>
            <p v-else>
                Token purchases are currently unavailable. You can still earn tokens by referring new users.
            </p> -->
            <p v-if="checkoutEnabled && pending" class="box info" role="status">
                Loading token offers...
            </p>
            <section v-else-if="checkoutEnabled && error" class="box empty-state" role="alert">
                <p>Unable to load token offers.</p>
            </section>
            <ul v-else-if="checkoutEnabled && hasOffers" class="offers column g-2" aria-label="Token offers">
                <li v-for="offer in offers" :key="offer.id" class="f-1 row g-2">
                    <button class="offer warning br-small row between f-1 b-0 p-4" type="button" :disabled="!canAddProduct(offer)" :aria-label="`Add ${offer.name} to cart for ${formatAs('currency', offer.price / 100, currency)}`" @click="addProduct(offer)">
                        <h2 class="tokens row g-2">
                            <i class="fa-solid fa-cube"></i>
                            <span>{{ offer.name.split(" ")[0] }}</span>
                        </h2>
                        <p>{{ formatAs('currency', offer.price / 100, currency) }}</p>
                    </button>
                    <button type="button" :disabled="!canAddProduct(offer)" :aria-label="`Add ${offer.name} to cart`" @click="addProduct(offer)">
                        <i class="fa-solid fa-cart-plus"></i>
                        <span>Add to Cart</span>
                    </button>
                </li>
            </ul>
            <p v-else-if="checkoutEnabled" class="text center" aria-live="polite">
                No token offers are currently available.
            </p>
            <p v-else-if="tokenProductsEnabled" class="box info p-4" role="status">
                Token purchases are currently unavailable.
            </p>
            <p v-else class="box info p-4" role="status">Token package sales are currently unavailable.</p>
            <p v-if="checkoutEnabled && allOffersAtCapacity" class="box info p-4" role="status">
                Your token balance is at capacity, so no package can be added.
            </p>
        </section>
        <section v-if="settings.canUseTokens" class="box column g-4 p-5" aria-labelledby="referrals-heading">
            <div class="row inline between">
                <h2>Referrals</h2>
                <button class="primary" type="button" @click="copyReferralLink">
                    <i class="fa-solid fa-handshake-simple"></i>
                    <span>Copy Link</span>
                </button>
            </div>
            <!-- TODO if a user has already submitted a referral, remove this redeem section -->
            <p>Refer a friend to earn {{ tokens.referralReward }} tokens when they create their account and confirm it using their email. Enter a valid referral code below to redeem the tokens for a referral from another user if you have already created an account. You can only submit a user referral code once, so choose carefully.</p>
            <form class="form" @submit.prevent="redeemReferral">
                <div class="field row">
                    <input type="text" class="f-1" autocomplete="off" :disabled="loading" v-model="referralCode" />
                    <ButtonSpinner class="link" type="submit" :loading="loading">
                        <i class="fa-solid fa-barcode"></i>
                        <span>{{ loading ? "Redeeming..." : "Redeem" }}</span>
                    </ButtonSpinner>
                </div>
            </form>
        </section>
    </article>
</template>

<style scoped lang="scss">
.offers-page {
    .offer {
        width: 100%;
        height: 100%;
        text-align: right;

        .tokens {
            justify-content: flex-end;
            align-items: center;
        }
    }

    .welcome {
        overflow-x: hidden;
    }
}
</style>