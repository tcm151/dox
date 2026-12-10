<script setup lang="ts">
const cart = useCart()
const route = useRoute()

const cartQuantity = computed(() => cart.items.value.reduce((total, item) => total + item.quantity, 0))

definePageMeta({
    layout: "simple",
    middleware: async (to) => {
        if (!ENV.isClient()) return

        const session = getSession()
        if (!session.isAuthenticated) {
            return navigateTo("/feed")
        }
        if (!hasTrait(session.user, "confirmed")) {
            return navigateTo("/profile/misc")
        }
        if (to.path === "/store/logs" && !hasRole(session.user, "admin")) {
            return navigateTo("/store/purchases")
        }
        if (to.path === "/store/adjustments" && !hasRole(session.user, "admin")) {
            return navigateTo("/store/purchases")
        }
        if (to.path === "/store/recovery" && !hasRole(session.user, "admin")) {
            return navigateTo("/store/purchases")
        }
        if (to.path.startsWith("/store/products") && !hasRole(session.user, "admin")) {
            return navigateTo("/store/offers")
        }

        const settings = useSettings()
        await callOnce("app.settings", () => settings.refresh())
        const tokenSalesEnabled = settings.canViewTokenOffers
        const membershipSalesEnabled = settings.canViewMembershipOffers

        if (to.path === "/store/offers" && !tokenSalesEnabled) {
            return navigateTo("/store/purchases")
        }
        if (to.path === "/store/cart" && !tokenSalesEnabled) {
            return navigateTo("/store/purchases")
        }
        if (to.path === "/store/subscriptions" && !membershipSalesEnabled) {
            return navigateTo("/store/purchases")
        }

        const tabs = useLastTab({ base: "store", default: tokenSalesEnabled ? "offers" : "purchases" })
        if (to.path === "/store") {
            return navigateTo(tabs.getLastTab())
        }
        tabs.setLastTab(to.path)
    },
})

const settings = useSettings()
const tabs = computed<TabItem[]>(() => {
    const session = getSession()
    const isAdmin = () => session.isAuthenticated && hasRole(session.user, "admin")
    const tokenSalesEnabled = settings.canViewTokenOffers
    const membershipSalesEnabled = settings.canViewMembershipOffers

    return [
        { route: "/store/products", icon: "fa-box-open", label: "Products", hide: () => !isAdmin() },
        { route: "/store/cart", icon: "fa-cart-shopping", label: "Cart", count: cartQuantity.value, hide: () => !tokenSalesEnabled },
        { route: "/store/offers", icon: "fa-cube", label: "Store", hide: () => !tokenSalesEnabled },
        { route: "/store/subscriptions", icon: "fa-users", label: "Memberships", hide: () => !membershipSalesEnabled },
        { route: "/store/purchases", icon: "fa-receipt", label: "Receipts" }, // TODO change this page to /receipts
        { route: "/store/adjustments", icon: "fa-money-bill-transfer", label: "Adjustments", hide: () => !isAdmin() },
        { route: "/store/recovery", icon: "fa-life-ring", label: "Recovery", hide: () => !isAdmin() },
        { route: "/store/logs", icon: "fa-clipboard-list", label: "Logs", hide: () => !isAdmin() },
    ]
})
</script>

<template>
    <PagedTabstrip class="store" :tabs="tabs">
        <div class="page column inline tabbed-content">
            <NuxtPage :key="route.path" />
        </div>
    </PagedTabstrip>
</template>
