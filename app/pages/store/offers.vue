<script setup lang="ts">
import type { Membership, PaymentSession, TokenPackage } from "@@/shared/types/payments"
import type { MembershipHistoryItem, ProductCatalog } from "@@/shared/types/requests"
import { useTokens } from "@@/shared/utils/tokens"

const cart = useCart()
const hints = useHints()
const session = getSession()
const tokens = useTokens(session)
const settings = useSettings()

const { public: { baseUrl } } = useRuntimeConfig()

const tokenCatalog = await useDatasource<ProductCatalog<TokenPackage>>("/api/store/products", { immediate: settings.canViewTokenOffers })
const membershipCatalog = await useDatasource<ProductCatalog<Membership>>("/api/store/subscriptions", { immediate: settings.canViewMembershipOffers })
const membershipHistory = await useAuthenticatedDatasource<MembershipHistoryItem[]>("/api/store/subscriptions/history", {
    immediate: session.isAuthenticated && settings.canViewMembershipOffers,
})

const loading = ref(false)
const checkingOut = ref<string>()
const referralCode = ref("")

const offers = computed(() => tokenCatalog.data.value?.offers ?? [])
const currency = computed(() => tokenCatalog.data.value?.currency ?? "cad")
const membershipOffers = computed(() => membershipCatalog.data.value?.offers ?? [])
const membershipCurrency = computed(() => membershipCatalog.data.value?.currency ?? "cad")
const currentMembership = computed(() => membershipHistory.data.value?.find(membership => membership.status === "pending" || membership.status === "active" || membership.status === "overdue"))
const catalogsPending = computed(() => tokenCatalog.pending.value || membershipCatalog.pending.value || (session.isAuthenticated && membershipHistory.pending.value))

const membershipAvailabilityStatus = computed(() => {
    if (!session.isAuthenticated) return
    if (membershipHistory.pending.value) return { message: "Checking your current membership...", color: "info", role: "status" }
    if (membershipHistory.error.value) return {
        message: "Unable to verify your membership status. Refresh before starting a new checkout.",
        color: "danger",
        role: "alert",
    }

    if (currentMembership.value?.status === "active") {
        return { message: "You already have an active membership. New membership checkout is unavailable.", color: "info", role: "status" }
    }
    if (currentMembership.value?.status === "pending") {
        return { message: "A membership payment is still pending. New membership checkout is unavailable.", color: "warning", role: "status" }
    }
    if (currentMembership.value?.status === "overdue") {
        return { message: "Your membership payment is overdue. Resolve it before starting another membership checkout.", color: "warning", role: "status" }
    }
})

const membershipCheckoutDisabled = computed(() => {
    if (checkingOut.value) return true
    if (!session.isAuthenticated) return false
    return membershipHistory.pending.value || !!membershipHistory.error.value || currentMembership.value !== undefined
})

const tokenCatalogStatus = computed(() => {
    if (!settings.canPurchaseTokens) {
        return {
            message: settings.canViewTokenOffers
                ? "Token purchases are currently unavailable."
                : "Token package sales are currently unavailable.",
            color: "info",
            role: "status",
        }
    }
    if (tokenCatalog.pending.value) return { message: "Loading token offers...", color: "info", role: "status" }
    if (tokenCatalog.error.value) return { message: "Unable to load token offers.", color: "danger", role: "alert" }
    if (!offers.value.length) return { message: "No token offers are currently available.", color: "empty-state", role: "status" }
})

const membershipCatalogStatus = computed(() => {
    if (!settings.canPurchaseMemberships) return { message: "Membership checkout is currently unavailable.", color: "info", role: "status" }
    if (membershipCatalog.pending.value) return { message: "Loading membership offers...", color: "info", role: "status" }
    if (membershipCatalog.error.value) return { message: "Unable to load membership offers.", color: "danger", role: "alert" }
    if (!membershipOffers.value.length) return { message: "No membership offers are currently available.", color: "empty-state", role: "status" }
})

const cartTokenTotal = computed(() => cart.items.value.reduce((total, item) => {
    const offer = offers.value.find(candidate => candidate.id === item.product)
    return total + (offer?.fulfillment.tokens ?? 0) * item.quantity
}, 0))

const invalidCartItems = computed(() => cart.items.value.some(item => !offers.value.some(offer => offer.id === item.product)))
const allOffersAtCapacity = computed(() => offers.value.length > 0 && offers.value.every(offer => !tokens.canReceiveTokens(cartTokenTotal.value + offer.fulfillment.tokens)))

async function refreshCatalogs() {
    const refreshes: Promise<void>[] = []
    if (settings.canViewTokenOffers) refreshes.push(tokenCatalog.refresh())
    if (settings.canViewMembershipOffers) refreshes.push(membershipCatalog.refresh())
    if (session.isAuthenticated && settings.canViewMembershipOffers) refreshes.push(membershipHistory.refresh())
    refreshes.push(session.refreshProfile().catch(error => hints.addError("Unable to refresh your profile.", error)))
    await Promise.all(refreshes)
}

function canAddTokens(offer: TokenPackage) {
    return settings.canPurchaseTokens && !invalidCartItems.value && tokens.canReceiveTokens(cartTokenTotal.value + offer.fulfillment.tokens)
}

function addProduct(offer: TokenPackage) {
    if (!canAddTokens(offer)) return

    cart.add(offer.id)
    hints.addSuccess(`${offer.name} added to your cart.`)
}

async function purchaseMembership(offer: Membership) {
    if (!settings.canPurchaseMemberships || membershipCheckoutDisabled.value) return

    checkingOut.value = offer.id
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
        checkingOut.value = undefined
    }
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
                <ButtonSpinner v-if="settings.canViewTokenOffers || settings.canViewMembershipOffers" class="primary" :loading="catalogsPending" @click="refreshCatalogs">
                    <i class="fa-solid fa-rotate"></i>
                    <span>Refresh</span>
                </ButtonSpinner>
            </div>
        </header>
        <section class="welcome box column g-2 p-5 text break">
            <div class="row between">
                <h2>Tokens</h2>
                <ClientOnly>
                    <p>
                        You currently have <strong>{{ session.user.tokens }}</strong> tokens.
                    </p>
                    <template #fallback>
                        <p>
                            You currently have <strong>0</strong> tokens.
                        </p>
                    </template>
                </ClientOnly>
            </div>
            <StatusBanner v-if="tokenCatalogStatus" :status="tokenCatalogStatus" class="p-4" />
            <ul v-else-if="offers.length" class="offers column g-2" aria-label="Token offers">
                <li v-for="offer in offers" :key="offer.id" class="row f-1 g-2">
                    <div class="box info row inline between f-1 p-4">
                        <h3 class="tokens row g-2">
                            <i class="fa-solid fa-cube"></i>
                            <span>{{ offer.name.split(" ")[0] }}</span>
                        </h3>
                        <p>
                            {{ formatAs('currency', offer.price / 100, currency) }}
                        </p>
                    </div>
                    <button class="primary" :disabled="!canAddTokens(offer)" :aria-label="`Add ${offer.name} to cart`" @click="addProduct(offer)">
                        <i class="fa-solid fa-cart-shopping"></i>
                    </button>
                </li>
            </ul>
            <p v-if="settings.canPurchaseTokens && allOffersAtCapacity" class="box info p-4" role="status">
                Your token balance is at capacity, so no package can be added.
            </p>
        </section>
        <section v-if="settings.canViewMembershipOffers" class="box column g-2 p-5" aria-labelledby="membership-heading">
            <h2 id="membership-heading">Memberships</h2>
            <p v-if="!settings.canUseTokens" class="box info p-4" role="status">
                Token use is disabled, so paid memberships will not include token stipends.
            </p>
            <StatusBanner v-if="membershipAvailabilityStatus" :status="membershipAvailabilityStatus" class="p-4" />
            <StatusBanner v-if="membershipCatalogStatus" :status="membershipCatalogStatus" class="p-4" />
            <ul v-else-if="membershipOffers.length" class="box column g-2" aria-label="Membership offers">
                <li v-for="offer in membershipOffers" :key="offer.id" class="row f-1 g-2">
                    <div class="box info row inline between f-1 p-4">
                        <h3 class="tokens row g-2">
                            <i class="fa-solid fa-cube"></i>
                            <span>{{ offer.name }}</span>
                        </h3>
                        <p>
                            {{ formatAs("currency", offer.price / 100, membershipCurrency) }}/{{ offer.billing.interval }}
                        </p>
                    </div>
                    <ButtonSpinner class="primary" aria-label="Continue to Checkout" :loading="checkingOut === offer.id" :disabled="membershipCheckoutDisabled" @click="purchaseMembership(offer)">
                        <i class="fa-solid fa-credit-card" aria-hidden="true"></i>
                    </ButtonSpinner>
                </li>
            </ul>
        </section>
        <section v-if="settings.canUseTokens" class="box column g-4 p-5" aria-labelledby="referrals-heading">
            <div class="row inline between">
                <h2>Referrals</h2>
                <button class="secondary" type="button" @click="copyReferralLink">
                    <i class="fa-solid fa-handshake-simple"></i>
                    <span>Copy Link</span>
                </button>
            </div>
            <!-- TODO if a user has already submitted a referral, remove this redeem section -->
            <p>
                Refer a friend to earn {{ tokens.referralReward }} tokens when they create their account and confirm it using their email.
                Enter a valid referral code below to redeem the tokens for a referral from another user if you have already created an account.
                You can only submit a user referral code once, so choose carefully.
            </p>
            <form class="form" @submit.prevent="redeemReferral">
                <div class="field row stretch">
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