<script setup lang="ts">
import type { NotificationPage } from "@@/shared/types"

const route = useRoute()
const events = useEvents()
const config = useSettings()
const session = getSession()

const { public: { site } } = useRuntimeConfig()
const homeRoute = computed(() => config.showPublicationHome ? "/" : "/feed")
const homeSelected = computed(() => config.showPublicationHome ? route.path === "/" : route.path.startsWith("/feed"))

const inbox = await useAuthenticatedDatasource<NotificationPage>("/api/profile/notifications", {
    query: {
        dismissed: false,
        pageSize: 1,
    },
    immediate: false,
    watch: false,
})
const unreadCount = computed(() => inbox.data.value?.total ?? 0)

watch(() => session.isAuthenticated ? session.user.id : "", (userId) => {
    if (userId) void inbox.refresh()
    else inbox.clear()
}, { immediate: true })

const login = useLogin()

function toggleUserManager() {
    events.publish(Trigger.toggleUserManager)
}
</script>

<template>
    <nav class="tabstrip row inline between">
        <div v-adaptive class="left row">
            <NuxtLink class="title" :class="{ selected: homeSelected }" :to="homeRoute" title="Home" aria-label="Home">
                <i class="fa-solid fa-box-archive" aria-hidden="true"></i>
                <span>{{ site.titleShort.toUpperCase() }}</span>
            </NuxtLink>
            <Authenticated>
                <NuxtLink v-if="hasRole(session.user, 'moderator')" :class="{ selected: route.path.startsWith('/moderator') }" to="/moderator" title="Moderator">
                    <i class="fa-solid fa-screwdriver-wrench" aria-hidden="true"></i>
                    <span>Moderator</span>
                </NuxtLink>
                <NuxtLink v-if="hasRole(session.user, 'admin')" :class="{ selected: route.path.startsWith('/admin') }" to="/admin" title="Admin">
                    <i class="fa-solid fa-shield" aria-hidden="true"></i>
                    <span>Admin</span>
                </NuxtLink>
                <NuxtLink v-if="config.app.publications.enabled && hasRole(session.user, 'admin')" :class="{ selected: route.path === '/publication' || route.path.startsWith('/publication/') }" to="/publication" title="Publication">
                    <i class="fa-solid fa-newspaper" aria-hidden="true"></i>
                    <span>Publication</span>
                </NuxtLink>
                <NuxtLink v-if="hasRole(session.user, 'developer')" :class="{ selected: route.path.startsWith('/developer') }" to="/developer" title="Developer">
                    <i class="fa-solid fa-code" aria-hidden="true"></i>
                    <span>Developer</span>
                </NuxtLink>
                <NuxtLink v-if="session.isAuthenticated && hasTrait(session.user, 'confirmed')" :class="{ selected: route.path.startsWith('/store') }" to="/store" title="Store" aria-label="Store">
                    <i class="fa-solid fa-coins" aria-hidden="true"></i>
                    <span>Store</span>
                </NuxtLink>
            </Authenticated>
        </div>
        <Transition name="slide">
            <div v-if="session.isAuthenticated" v-adaptive class="right row">
                <button v-if="config.app.misc.feedback.enabled" title="Feedback" aria-label="Feedback" @click="events.publish(Trigger.toggleFeedback)">
                    <i class="fa-solid fa-keyboard" aria-hidden="true"></i>
                </button>
                <NuxtLink :class="{ selected: route.path.startsWith('/editor') }" to="/editor" title="Submit">
                    <i class="fa-solid fa-feather" aria-hidden="true"></i>
                    <span>Submit</span>
                </NuxtLink>
                <NuxtLink class="inbox-link row inline g-1" :class="{ selected: route.path.startsWith('/inbox') }" to="/inbox" title="Inbox">
                    <div class="icon-with-count">
                        <i class="fa-solid fa-inbox" aria-hidden="true"></i>
                        <Tag v-if="unreadCount > 0" class="icon-count-badge danger inverted py-0 px-1 br-large" aria-hidden="true">
                            {{ unreadCount > 99 ? "99+" : unreadCount }}
                        </Tag>
                    </div>
                    <span>Inbox</span>
                </NuxtLink>
                <NuxtLink to="/profile" :aria-label="session.user?.name ? `Profile ${session.user.name}` : 'Profile'" @contextmenu.prevent="toggleUserManager">
                    <i class="fa-solid fa-user" aria-hidden="true"></i>
                    <span>{{ session.user?.name }}</span>
                </NuxtLink>
                <button title="Logout" aria-label="Logout" @click="session.logout(true)" @contextmenu.prevent="session.logout(false)">
                    <i class="fa-solid fa-right-from-bracket" aria-hidden="true"></i>
                </button>
            </div>
            <div v-else v-adaptive class="right row">
                <button type="button" aria-label="Login" @click="login.open()">
                    <i class="fa-solid fa-right-from-bracket" aria-hidden="true"></i>
                    <span>Login</span>
                </button>
                <NuxtLink to="/register" aria-label="Register">
                    <i class="fa-solid fa-user-plus" aria-hidden="true"></i>
                    <span>Register</span>
                </NuxtLink>
            </div>
        </Transition>
    </nav>
</template>

<style scoped lang="scss">
div.left, div.right {
    flex: 1 1 0;
    min-width: 0;
}

div.right {
    justify-content: flex-end;
}

div.left.row.adaptive.compact > a span,
div.right.row.adaptive.compact > a span,
div.right.row.adaptive.compact > button span {
    display: none;
}

@keyframes slide {
    from { transform: translate(100%, 0) }
    to { transform: translate(0, 0) }
}

.slide-enter-active {
    animation: slide var(--motion-duration-quick) var(--motion-easing-out) backwards var(--motion-duration-fast);
}

.slide-leave-active {
    animation: slide var(--motion-duration-fast) var(--motion-easing-in) reverse;
}
</style>