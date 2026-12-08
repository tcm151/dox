<script setup lang="ts">
const cart = useCart()
const route = useRoute()

const cartQuantity = computed(() => cart.items.value.reduce((total, item) => total + item.quantity, 0))

definePageMeta({
    layout: "simple",
    middleware: (to) => {
        if (!ENV.isClient()) return

        const session = getSession()
        if (!session.isAuthenticated) {
            return navigateTo("/feed")
        }
        if (!hasTrait(session.user, "confirmed")) {
            return navigateTo("/profile/misc")
        }

        const tabs = useLastTab({ base: "store", default: "offers" })
        if (to.path === "/store") {
            return navigateTo(tabs.getLastTab())
        }
        tabs.setLastTab(to.path)
    },
})

const tabs = computed<TabItem[]>(() => [
    { route: "/store/cart", icon: "fa-cart-shopping", label: "Cart", count: cartQuantity.value },
    { route: "/store/offers", icon: "fa-cube", label: "Store" },
    { route: "/store/subscriptions", icon: "fa-users", label: "Membership" },
    { route: "/store/purchases", icon: "fa-receipt", label: "Purchases" },
])
</script>

<template>
    <PagedTabstrip class="store" :tabs="tabs">
        <div class="page column inline tabbed-content">
            <NuxtPage :key="route.path" />
        </div>
    </PagedTabstrip>
</template>
