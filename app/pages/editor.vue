<script setup lang="ts">
const route = useRoute()

definePageMeta({
    layout: 'simple',
    middleware: (to, from) => {
        if (!ENV.isClient()) return

        const session = getSession()
        if (to.path.startsWith("/editor") && !session.isAuthenticated) {
            return abortNavigation()
        }

        const settings = useSettings()
        if (to.path === "/editor/post" && !settings.canPublishPosts) {
            return abortNavigation()
        }
        if (to.path === "/editor/thread" && !settings.canPublishThreads) {
            return abortNavigation()
        }

        const defaultTab = settings.app.publications.enabled && !hasRole(session.user, "author") ? "thread" : "post"
        const tabs = useLastTab({ base: "editor", default: defaultTab })
        if (to.path === "/editor") {
            return navigateTo(tabs.getLastTab())
        }
        else {
            tabs.setLastTab(to.path)
        }
    }
})

const settings = useSettings()

const tabs = ref<TabItem[]>([
    { route: '/editor/drafts', icon: 'fa-compass-drafting', label: 'Drafts' },
    { route: '/editor/post', icon: 'fa-feather', label: 'Post', hide: () => !settings.canPublishPosts },
    { route: '/editor/link', icon: 'fa-link', label: 'Link', hide: () => !settings.canPublishLinks },
    { route: '/editor/thread', icon: 'fa-message', label: 'Thread', hide: () => !settings.canPublishThreads },
    { route: '/editor/image', icon: 'fa-images', label: 'Gallery', hide: () => !settings.canPublishGalleries },
    { route: '/editor/recording', icon: 'fa-music', label: 'Recording', hide: () => !settings.canPublishRecordings },
    { route: '/editor/video', icon: 'fa-video', label: 'Video', hide: () => !settings.canPublishVideos },
    { route: '/editor/poll', icon: 'fa-list', label: 'Poll', hide: () => !settings.canPublishPolls },
])

</script>

<template>
    <PagedTabstrip class="editor" :tabs="tabs">
        <div class="page column inline">
            <NuxtPage :key="route.path" />
        </div>
    </PagedTabstrip>
</template>

<style scoped lang="scss">
article.editor {
    width: stretch;
    height: 100%;
    min-height: 0;
    overflow: hidden;
}

.page {
    flex: 1 1 auto;
    width: stretch;
    min-height: 0;
    overflow: hidden;
}
</style>