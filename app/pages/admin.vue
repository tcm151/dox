<script setup lang="ts">
const route = useRoute()
const settings = useSettings()

definePageMeta({
    layout: 'simple',
    middleware: (to, from) => {
        if (!ENV.isClient()) return

        const session = getSession()
        if (to.path.startsWith("/admin")) {
            if (!session.isAuthenticated || !hasRole(session.user, "admin")) {
                return abortNavigation()
            }
        }
        
        const tabs = useLastTab({ base: "admin", default: "users" })
        if (to.path === "/admin") {
            const lastTab = tabs.getLastTab()
            return navigateTo(lastTab.startsWith("/admin/products") ? "/admin/users" : lastTab)
        }
        else {
            tabs.setLastTab(to.path)
        }
    }
})

const tabs = ref<TabItem[]>([
    { route: '/admin/pins', icon: 'fa-thumbtack', label: 'Pins' },
    { route: '/admin/users', icon: 'fa-user', label: 'Users' },
    { route: '/admin/topics', icon: 'fa-tags', label: 'Topics' },
    { route: '/admin/publication', icon: 'fa-newspaper', label: 'Publication', hide: () => !settings.app.publications.enabled },
    { route: '/admin/feedback', icon: 'fa-comment', label: 'Feedback', hide: () => !settings.app.misc.feedback.enabled },
    { route: '/admin/settings', icon: 'fa-gear', label: 'Settings' },
])

</script>

<template>
    <PagedTabstrip class="admin" :tabs="tabs">
        <div class="page column inline tabbed-content">
            <NuxtPage :key="route.path" />
        </div>
    </PagedTabstrip>
</template>

<style scoped lang="scss">
</style>