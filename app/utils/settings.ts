import type { AppSettings, UserSettings } from "@@/shared/types"
import type { UpdateUserSettingsRequest } from "@@/shared/types/requests"

export const defaultAppearanceColors: AppSettings["appearance"]["colors"] = {
    primary: "#2D2E42",
    secondary: "#6A6C77",
    link: "#78C3FB",
    linkAlt: "#D0EAFE",
    info: "#8783D1",
    infoAlt: "#DBDAF1",
    success: "#1FAD83",
    successAlt: "#BEF3E4",
    warning: "#FFBF1A",
    warningAlt: "#FFECBA",
    danger: "#F55D3E",
    dangerAlt: "#FDD7CF",
    light: "#FAFAFA",
    dark: "#2D2E42",
}

export const feedSettingsByRoute: Partial<Record<string, keyof AppSettings["feeds"]>> = {
    "/feed/search": "search",
    "/feed/topics": "topics",
    "/feed/home": "discover",
    "/feed/posts": "posts",
    "/feed/links": "links",
    "/feed/threads": "threads",
    "/feed/gallery": "images",
    "/feed/recordings": "audio",
}

export const useSettings = defineStore("app.settings", () => {
    const app = ref<AppSettings>({
        id: "appSettings:default", 
        admin: {
            setup: false,
            access: {
                private: false,
            },
            registration: {
                mode: "public",
                inviteExpiry: "",
            },
        },
        about: {
            summary: "",
        },
        appearance: {
            mode: "light",
            allowModeSwitch: true,
            colors: { ...defaultAppearanceColors },
        },
        email: {
            support: "",
            additional: "",
            spool: {
                dailyLimit: 100,
                batchLimit: 10,
                maxRetries: 3,
            },
        },
        moderation: {
            perTopic: 3,
            threshold: 2,
            slowModes: [30, 60, 300, 900],
        },
        content: {
            visibility: {
                nsfw: "mask",
                spoiler: "mask",
            },
        },
        voting: {
            enabled: true,
            misleading: true,
            negative: true,
        },
        topics: {
            perSubmission: 3,
            restrict: false,
            allowed: [],
        },
        feeds: {
            search: true,
            discover: true,
            saved: false,
            topics: true,
            posts: true,
            links: true,
            threads: false,
            images: true,
            audio: false,
            video: false,
            polls: false,
            hot: {
                recency: 24,
            },
        },
        posts: {
            enabled: true,
        },
        links: {
            enabled: true,
        },
        threads: {
            enabled: false,
        },
        publications: {
            enabled: false,
            contributors: false,
            home: false,
            feed: false,
            threads: {
                enabled: false,
            },
        },
        media: {
            tokens: {
                enabled: false,
            },
            images: {
                enabled: true,
                uploadLimit: 10,
                attachments: {
                    posts: true,
                    threads: true,
                    threadLimit: 3,
                },
            },
            gallery: {
                enabled: true,
            },
            audio: {
                enabled: false,
                uploadLimit: 100,
            },
            video: {
                enabled: false,
                uploadLimit: 500,
            }
        },
        polls: {
            enabled: false,
        },
        tokens: {
            enabled: false,
        },
        payments: {
            checkout: {
                enabled: false,
            },
            store: {
                enabled: false,
            },
            products: {
                enabled: false,
            },
            subscriptions: {
                enabled: false,
            },
        },
        misc: {
            feedback: {
                enabled: true,
                allowAnonymous: false,
            }
        }
    })

    const showPublicationHome = computed(() => app.value.publications.enabled && app.value.publications.home)
    const showPublicationFeed = computed(() => app.value.publications.enabled && app.value.publications.feed)
    const showPublicationTab = computed(() => showPublicationFeed.value && !showPublicationHome.value && app.value.feeds.discover)

    const canPublishPosts = computed(() => {
        if (!app.value.posts.enabled) return false
        if (!app.value.publications.enabled) return true

        const session = getSession()
        return !session.isAuthenticated || hasRole(session.user, "author")
    })
    const canPublishThreads = computed(() => app.value.threads.enabled && (!app.value.publications.enabled || app.value.publications.threads.enabled))
    const canPublishLinks = computed(() => app.value.links.enabled && !app.value.publications.enabled)
    const canPublishGalleries = computed(() => app.value.media.images.enabled && app.value.media.gallery.enabled && !app.value.publications.enabled)
    const canPublishRecordings = computed(() => app.value.media.audio.enabled && !app.value.publications.enabled)
    const showVideoEditor = computed(() => app.value.media.video.enabled && !app.value.publications.enabled)
    const showPollEditor = computed(() => app.value.polls.enabled && !app.value.publications.enabled)
    const canUseTokens = computed(() => app.value.tokens.enabled)
    const canViewTokens = computed(() => app.value.payments.store.enabled && app.value.payments.products.enabled && canUseTokens.value)
    const canPurchaseTokens = computed(() => app.value.payments.checkout.enabled && canViewTokens.value)
    const canViewMembershipOffers = computed(() => app.value.payments.store.enabled && app.value.payments.subscriptions.enabled)
    const canPurchaseMemberships = computed(() => app.value.payments.checkout.enabled && canViewMembershipOffers.value)

    async function refresh() {
        app.value = await useApi<AppSettings>("/api/settings/default", {
            method: "GET"
        })
    }

    async function update(updatedSettings: AppSettings): Promise<void> {
        app.value = await useApi<AppSettings>("/api/admin/settings/default/update", {
            body: updatedSettings,
        })
    }

    async function completeSetup(): Promise<void> {
        app.value.admin = await useApi<AppSettings["admin"]>("/api/admin/settings/default/setup/complete", {
            method: "POST",
        })
    }

    return {
        app,
        showPublicationHome,
        showPublicationFeed,
        showPublicationTab,
        canPublishPosts,
        canPublishThreads,
        canPublishLinks,
        canPublishGalleries,
        canPublishRecordings,
        showVideoEditor,
        showPollEditor,
        canUseTokens,
        canViewTokens,
        canPurchaseTokens,
        canViewMembershipOffers,
        canPurchaseMemberships,
        refresh,
        update,
        completeSetup,
    }
})

function defaultSettings(): UserSettings {
    return {
        id: "userSettings:default",
        user: "user:temp" as UserSettings["user"],
        feed: { type: "popular", sort: "hot" },
        comments: { sort: "hot" },
        content: {
            visibility: {},
            filters: {
                muted: [],
                blocked: [],
            },
        },
        privacy: { profile: "public" },
        ui: { hoverAnimations: true, hintDuration: 2500, colorMode: "default" },
        notifications: { inApp: true, email: false },
    }
}

export const useUserSettings = defineStore("user.preferences", () => {
    const events = useEvents()
    const session = getSession()

    const preferences = ref<UserSettings>(defaultSettings())

    const loading = ref(false)
    const loaded = ref(false)
    const saving = ref(false)
    const loadError = ref<unknown>()
    const pending = computed(() => loading.value || !loaded.value || saving.value)
    let generation = 0

    watch(() => preferences.value.ui.hoverAnimations, enabled => {
        if (!ENV.isClient()) return
        document.documentElement.dataset.hoverAnimations = String(enabled)
    }, { immediate: true })

    function isCurrent(userId: string, requestGeneration: number): boolean {
        return requestGeneration === generation
            && session.isAuthenticated
            && session.user.id === userId
    }

    function resetForIdentity(): void {
        generation++
        preferences.value = defaultSettings()
        loading.value = false
        loaded.value = false
        saving.value = false
        loadError.value = undefined
    }

    async function refresh(): Promise<boolean> {
        if (loading.value) return false
        const userId = session.user.id
        const token = session.tokens.access
        if (!session.isAuthenticated || userId === "user:temp" || !token) return false

        const requestGeneration = generation
        loading.value = true
        loadError.value = undefined
        try {
            const result = await useApi<UserSettings>("/api/profile/settings", {
                method: "GET",
                headers: { Authorization: token },
            })
            if (!isCurrent(userId, requestGeneration)) return false
            preferences.value = result
            loaded.value = true
            return true
        }
        catch (error) {
            if (!isCurrent(userId, requestGeneration)) return false
            loadError.value = error
            return false
        }
        finally {
            if (isCurrent(userId, requestGeneration)) loading.value = false
        }
    }

    async function save(): Promise<boolean> {
        const userId = session.user.id
        const token = session.tokens.access
        const requestGeneration = generation
        if (!session.isAuthenticated || userId === "user:temp" || !token) return false
        if (!loaded.value && !await refresh()) return false
        if (!isCurrent(userId, requestGeneration) || saving.value || !loaded.value) return false
        saving.value = true

        try {
            const { notifications, feed, comments, privacy, ui, content: { visibility } } = preferences.value
            const result = await useApi<UserSettings>("/api/profile/settings/update", {
                method: "PUT",
                headers: { Authorization: token },
                body: {
                    notifications,
                    feed,
                    comments,
                    privacy,
                    ui,
                    content: { visibility },
                } satisfies UpdateUserSettingsRequest,
            })
            if (!isCurrent(userId, requestGeneration)) return false
            preferences.value = result
            return true
        }
        catch (error) {
            if (!isCurrent(userId, requestGeneration)) return false
            throw error
        }
        finally {
            if (isCurrent(userId, requestGeneration)) saving.value = false
        }
    }

    watch(
        [() => session.user.id, () => session.isAuthenticated],
        resetForIdentity,
        { flush: "sync", immediate: true },
    )
    events.subscribe(Trigger.authenticatedUser, () => {
        resetForIdentity()
        void refresh()
    })
    events.subscribe(Trigger.userLoggedOut, resetForIdentity)
    if (session.isAuthenticated && session.user.id !== "user:temp") void refresh()

    return { preferences, loading, loaded, saving, loadError, pending, refresh, save }
})