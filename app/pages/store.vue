<script setup lang="ts">
import { referralRewardTokens, tokenPurchaseBaselineCanadianDollars, tokenPurchaseBaselineTokens } from "@@/shared/utils/tokenEconomy"

definePageMeta({
    layout: 'simple'
})

const hints = useHints()
const session = getSession()
const settings = useSettings()
const { public: { baseUrl } } = useRuntimeConfig()

const offers = ref([1, 2, 5, 10].map(multiplier => ({
    cost: multiplier * tokenPurchaseBaselineCanadianDollars,
    tokens: multiplier * tokenPurchaseBaselineTokens,
})))

function copyReferralLink() {
    const referralLink = `${baseUrl}/register?referral=${extractId(session.user.id)}`
    navigator.clipboard.writeText(referralLink)
    hints.addSuccess('Copied link to clipboard.')
    hints.addMessage(`Share with another someone to get ${referralRewardTokens} free tokens when they create their account.`)
}

const loading = ref(false)
const referralCode = ref("")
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
            hints.addSuccess(`Referral redeemed. ${referralRewardTokens} tokens were added.`)
            referralCode.value = ""
        }
        else {
            hints.addWarning("A referral has already been redeemed for this account.")
        }
    }
    catch (error: any) {
        hints.addError(error.data?.message || "Unable to redeem this referral.", error)
    }
    finally {
        loading.value = false
    }
}
</script>

<template>
    <article class="store-page content-width grid center g-2 py-4">
        <!-- <section class="mb-4">
            <div class="box banner">
                <h2>This could be your ad.</h2>
                <p>Contact to showcase your product/service on this storefront.</p>
            </div>
        </section> -->
        <ul v-if="settings.app.payments.checkout.enabled" class="offers box row wrap g-4 p-5" aria-label="Token offers">
            <li v-for="offer in offers" :key="offer.cost" class="offer clickable warning br-small f-1 b-0 p-5" @click="hints.addMessage('We are still working on this...')">
                <h2 class="tokens row g-2">
                    <span>{{ offer.tokens.toLocaleString() }}</span>
                    <i class="fa-solid fa-cube"></i>
                </h2>
                <p>{{ formatAs('currency', offer.cost) }}</p>
            </li>
        </ul>
        <p v-else class="box info p-4" role="status">Token purchases are currently unavailable.</p>
        <section class="row wrap g-2">
            <div class="welcome box column f-1 g-2 p-5 text break">
                <h2 class="row inline g-2">
                    <i class="fa-solid fa-cube"></i>
                    <span>Store</span>
                </h2>
                <p v-if="settings.app.payments.checkout.enabled">You can buy additional tokens here. You need tokens to upload images and award posts. You start with some tokens for free, and can gain more by referring new users.</p>
                <p v-else>Token purchases are currently unavailable. You can still earn tokens by referring new users.</p>
                <ClientOnly>
                    <p>You currently have <strong>{{ session.user.tokens }}</strong> tokens.</p>
                    <template #fallback>
                        <p>You currently have <strong>0</strong> tokens.</p>
                    </template>
                </ClientOnly>
            </div>
            <div class="referrals box f-1 grid center g-4 p-5">
                <button class="link px-6 py-4" @click="copyReferralLink">
                    <i class="fa-solid fa-handshake-simple"></i>
                    <span>Refer a Friend</span>
                </button>
                <form class="field" @submit.prevent="redeemReferral">
                    <input id="referral-code" type="text" placeholder="Referral Code..." autocomplete="off" :disabled="loading" v-model="referralCode" />
                </form>
                <button class="link px-6 py-4" type="submit" :disabled="loading">
                    <i class="fa-solid fa-barcode"></i>
                    <span>{{ loading ? "Redeeming..." : "Redeem" }}</span>
                </button>
            </div>
        </section>
        <!-- <section>
            <div class="box banner mt-4">
                <h2>This could be your ad.</h2>
                <p>Contact to showcase your product on this storefront.</p>
            </div>
        </section> -->
    </article>
</template>

<style scoped lang="scss">
.store-page {
    .offer {
        text-align: right;

        .tokens {
            justify-content: flex-end;
            align-items: center;
        }
    }

    .welcome {
        flex-basis: 50%;
        overflow-x: hidden;
    }

    .referrals {
        flex-basis: 10%;
    }

    .box.banner {
        text-align: center;
        border: 2px solid var(--secondary-3);
        color: var(--dark-2);
        background-color: var(--secondary-2);
    }
}
</style>