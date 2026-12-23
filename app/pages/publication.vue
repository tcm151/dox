<script setup lang="ts">
import type { Publication } from "@@/shared/types"

const route = useRoute()
const settings = useSettings()

definePageMeta({
    layout: "simple",
    middleware: async (to) => {
        if (!ENV.isClient()) return

        const session = getSession()
        if (!session.isAuthenticated || !hasRole(session.user, "admin")) {
            return navigateTo("/")
        }

        const settings = useSettings()
        await callOnce("app.settings", () => settings.refresh())
        if (!settings.app.publications.enabled) {
            return navigateTo("/admin/settings")
        }

        if (to.path === "/publication/profile/editor") return

        const publication = await useApi<Publication | undefined>("/api/admin/publication", { method: "GET" })
        if (!publication) {
            return navigateTo({ path: "/publication/profile/editor", query: to.query })
        }

        const tabs = useLastTab({ base: "publication", default: "profile" })
        if (to.path === "/publication") {
            return navigateTo(tabs.getLastTab())
        }
        tabs.setLastTab(to.path)
    },
})

const tabs: TabItem[] = [
    { route: "/publication/profile", icon: "fa-newspaper", label: "Profile" },
    { route: "/publication/contributors", icon: "fa-users", label: "Contributors", hide: () => !settings.app.publications.contributors },
    { route: "/publication/analytics", icon: "fa-chart-column", label: "Analytics" },
]
</script>

<template>
    <PagedTabstrip class="publication" :tabs="tabs">
        <div class="page column inline tabbed-content">
            <NuxtPage :key="route.path" />
        </div>
    </PagedTabstrip>
</template>
