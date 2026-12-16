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

        const settings = useSettings().app
        const publicationMode = settings.publications.enabled
        const isAuthor = hasRole(session.user, "author")
        if (to.path === "/editor/post" && (!settings.posts.enabled || (publicationMode && !isAuthor))) {
            return abortNavigation()
        }
        if (to.path === "/editor/thread" && (!settings.threads.enabled || (publicationMode && !settings.publications.threads.enabled))) {
            return abortNavigation()
        }

        const defaultTab = publicationMode && !isAuthor ? "thread" : "post"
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
const session = getSession()

const tabs = ref<TabItem[]>([
    { route: '/editor/drafts', icon: 'fa-compass-drafting', label: 'Drafts' },
    { route: '/editor/post', icon: 'fa-feather', label: 'Post', hide: () => !settings.app.posts.enabled || (settings.app.publications.enabled && !hasRole(session.user, 'author')) },
    { route: '/editor/link', icon: 'fa-link', label: 'Link', hide: () => !settings.app.links.enabled || settings.app.publications.enabled },
    { route: '/editor/thread', icon: 'fa-message', label: 'Thread', hide: () => !settings.app.threads.enabled || (settings.app.publications.enabled && !settings.app.publications.threads.enabled) },
    { route: '/editor/image', icon: 'fa-images', label: 'Gallery', hide: () => !settings.app.media.gallery.enabled || settings.app.publications.enabled },
    { route: '/editor/recording', icon: 'fa-music', label: 'Recording', hide: () => !settings.app.media.audio.enabled || settings.app.publications.enabled },
    { route: '/editor/video', icon: 'fa-video', label: 'Video', hide: () => !settings.app.media.video.enabled || settings.app.publications.enabled },
    { route: '/editor/poll', icon: 'fa-list', label: 'Poll', hide: () => !settings.app.polls.enabled || settings.app.publications.enabled },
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