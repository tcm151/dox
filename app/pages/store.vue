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
        if (to.path === "/store/logs" && !hasRole(session.user, "admin")) {
            return navigateTo("/store/purchases")
        }
        if (to.path.startsWith("/store/products") && !hasRole(session.user, "admin")) {
            return navigateTo("/store/offers")
        }

        const tabs = useLastTab({ base: "store", default: "offers" })
        if (to.path === "/store") {
            return navigateTo(tabs.getLastTab())
        }
        tabs.setLastTab(to.path)
    },
})

const tabs = computed<TabItem[]>(() => {
    const session = getSession()
    const isAdmin = () => session.isAuthenticated && hasRole(session.user, "admin")
    return [
        { route: "/store/products", icon: "fa-box-open", label: "Products", hide: () => !isAdmin() },
        { route: "/store/cart", icon: "fa-cart-shopping", label: "Cart", count: cartQuantity.value },
        { route: "/store/offers", icon: "fa-cube", label: "Store" },
        { route: "/store/subscriptions", icon: "fa-users", label: "Memberships" },
        { route: "/store/purchases", icon: "fa-receipt", label: "Receipts" }, // TODO change this page to /receipts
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
