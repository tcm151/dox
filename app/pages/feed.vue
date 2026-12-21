<script setup lang="ts">
import SiteFooter from "~/components/navigation/SiteFooter.vue"

const route = useRoute()
const settings = useSettings()

definePageMeta({
    middleware: (to) => {
        const settings = useSettings()
        const path = to.path.replace(/\/$/, "")
        const isPublication = path === "/feed/publication"
        if (isPublication && !settings.showPublicationTab) {
            return abortNavigation(createError({ statusCode: 404, statusMessage: "Feed is not available." }))
        }
        if (settings.showPublicationTab && (path === "/feed" || path === "/feed/home")) {
            return navigateTo({ path: "/feed/publication", query: to.query, hash: to.hash })
        }

        if (!ENV.isClient()) return

        const tabs = useLastTab({ base: "feed", default: "home" })
        if (path === "/feed") {
            const lastTab = tabs.getLastTab()
            const lastTabSetting = feedSettingsByRoute[lastTab]
            if (lastTabSetting && settings.app.feeds[lastTabSetting]) {
                return navigateTo(lastTab)
            }

            const firstAvailable = Object.entries(feedSettingsByRoute)
                .find(([, setting]) => setting && settings.app.feeds[setting])?.[0]
            if (firstAvailable) return navigateTo(firstAvailable)

            return abortNavigation(createError({ statusCode: 404, statusMessage: "Feed is not available." }))
        }
        else {
            tabs.setLastTab(isPublication ? "/feed/home" : path)
        }
    }
})

const tabs = ref<TabItem[]>([
    { route: '/feed/search', icon: 'fa-magnifying-glass', label: 'Search', hide: () => !settings.app.feeds.search },
    { route: '/feed/topics', icon: 'fa-tags', label: 'Topics', hide: () => !settings.app.feeds.topics },
    { route: '/feed/home', icon: 'fa-house', label: 'Home', hide: () => !settings.app.feeds.discover || settings.showPublicationTab },
    { route: '/feed/publication', icon: 'fa-newspaper', label: 'Publication', hide: () => !settings.showPublicationTab },
    { route: '/feed/posts', icon: 'fa-newspaper', label: 'Posts', hide: () => !settings.app.feeds.posts },
    { route: '/feed/links', icon: 'fa-link', label: 'Links', hide: () => !settings.app.feeds.links },
    { route: '/feed/threads', icon: 'fa-comments', label: 'Threads', hide: () => !settings.app.feeds.threads },
    { route: '/feed/gallery', icon: 'fa-images', label: 'Galleries', hide: () => !settings.app.feeds.images },
    { route: '/feed/recordings', icon: 'fa-microphone', label: 'Recordings', hide: () => !settings.app.feeds.audio },
])

</script>

<template>
    <PagedTabstrip class="admin" :tabs="tabs">
        <div v-scroll-position="route.fullPath" class="page column inline f-1">
            <div class="feed-content column inline f-1">
                <NuxtPage :key="route.path" />
            </div>
            <SiteFooter />
        </div>
    </PagedTabstrip>
</template>

<style scoped lang="scss">
.page {
    width: 100%;
    min-height: 0;
    overflow-y: auto;
}

.feed-content {
    width: 100%;
    flex-shrink: 0;
}
</style>