<script setup lang="ts">
import type { NotificationPage } from "@@/shared/types"

const route = useRoute()
const events = useEvents()
const config = useSettings()
const session = getSession()

const { public: { site } } = useRuntimeConfig()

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

const accounts = useLocalStorage<any[]>("profiles", [])
async function login() {
    if (accounts.value.length > 0) {
        events.publish(Trigger.toggleUserManager)
    }
    else {
        events.publish(Trigger.toggleLogin)
    }
}

function toggleUserManager() {
    events.publish(Trigger.toggleUserManager)
}
</script>

<template>
    <nav class="tabstrip row inline between">
        <div class="left row">
            <NuxtLink class="title" :class="{ selected: route.path.startsWith('/feed') }" to="/feed" title="Home" aria-label="Home">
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
                <NuxtLink v-if="hasRole(session.user, 'developer')" :class="{ selected: route.path.startsWith('/developer') }" to="/developer" title="Developer">
                    <i class="fa-solid fa-code" aria-hidden="true"></i>
                    <span>Developer</span>
                </NuxtLink>
            </Authenticated>
            <NuxtLink v-if="config.app.media.tokens.enabled" to="/store" title="Store" aria-label="Store">
                <i class="fa-solid fa-coins" aria-hidden="true"></i>
            </NuxtLink>
        </div>
        <Transition name="slide">
            <div v-if="session.isAuthenticated" class="right row">
                <button v-if="config.app.misc.feedback.enabled" title="Feedback" aria-label="Feedback" @click="events.publish(Trigger.toggleFeedback)">
                    <i class="fa-solid fa-keyboard" aria-hidden="true"></i>
                </button>
                <NuxtLink :class="{ selected: route.path.startsWith('/editor') }" to="/editor" title="Submit">
                    <i class="fa-solid fa-feather" aria-hidden="true"></i>
                    <span>Submit</span>
                </NuxtLink>
                <NuxtLink class="inbox-link row inline g-1" :class="{ selected: route.path.startsWith('/inbox') }" to="/inbox" title="Inbox">
                    <div class="inbox-icon">
                        <i class="fa-solid fa-inbox" aria-hidden="true"></i>
                        <Tag v-if="unreadCount > 0" class="inbox-count danger inverted py-0 px-1 br-large" aria-hidden="true">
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
            <div class="right row" v-else>
                <button type="button" @click="login">
                    <i class="fa-solid fa-right-from-bracket" aria-hidden="true"></i>
                    <span>Login</span>
                </button>
                <NuxtLink to="/register">
                    <i class="fa-solid fa-user-plus" aria-hidden="true"></i>
                    <span>Register</span>
                </NuxtLink>
            </div>
        </Transition>
    </nav>
</template>

<style scoped lang="scss">
div.left {
    a.title {
        @media (max-width: $bp-mobile) {
            span { display: none; }
        }
    }

    a:not(.title), button {
        @media (max-width: $bp-desktop) {
            span { display: none; }
        }
    }
}

div.right {
    top: 1px;
    right: 0;
    position: absolute;

    a.inbox-link {
        .inbox-icon {
            position: relative;
            display: inline-flex;
            align-items: center;
        }

        .inbox-count {
            position: absolute;
            top: -0.25rem;
            left: -0.5rem;
            display: flex;
            min-width: 1rem;
            height: 1rem;
            align-items: center;
            justify-content: center;
            font-size: 0.65rem;
            line-height: 1;
        }
    }

    @media (max-width: $bp-tablet) {
        span { display: none; }
    }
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