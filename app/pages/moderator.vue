<script setup lang="ts">
const route = useRoute()

definePageMeta({
    layout: 'simple',
    middleware: (to, from) => {
        if (!ENV.isClient()) return
        
        const session = getSession()
        if (to.path.startsWith("/moderator")) {
            if (!session.isAuthenticated || !hasRole(session.user, "moderator")) {
                return abortNavigation()
            }
        }

        const tabs = useLastTab({ base: "moderator", default: "topics" })
        if (to.path === "/moderator") {
            return navigateTo(tabs.getLastTab())
        }
        else {
            tabs.setLastTab(to.path)
        }
    }
})

const tabs = ref<TabItem[]>([
    { route: '/moderator/topics', icon: 'fa-tags', label: 'Topics' },
    { route: '/moderator/reports', icon: 'fa-flag', label: 'Reports' },
    { route: '/moderator/requests', icon: 'fa-bell', label: 'Requests' },
    { route: '/moderator/logs', icon: 'fa-clipboard-list', label: 'Logs' },
])

</script>

<template>
    <PagedTabstrip class="moderator" :tabs="tabs">
        <section class="page column inline tabbed-content">
            <NuxtPage :key="route.path" />
        </section>
    </PagedTabstrip>
</template>

<style scoped lang="scss">
</style>