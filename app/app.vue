<script setup lang="ts">
const config = useRuntimeConfig()
const route = useRoute()
const events = useEvents()
const settings = useSettings()
const userSettings = useUserSettings()

const site = config.public.site
const siteTitle = site.title.trim()
const previewBrand = siteTitle && siteTitle.toLowerCase() !== "classicforum"
    ? `${siteTitle} | ClassicForum`
    : "ClassicForum"
const aboutTitle = `About ${previewBrand}`
const sitePath = computed(() => route.path.replace(/\/$/, ""))
const baseUrl = config.public.baseUrl.trim() || useRequestURL().origin
const publicUrl = URL.canParse(baseUrl) ? new URL(baseUrl) : undefined
const previewOrigin = publicUrl?.protocol === "https:" || publicUrl?.protocol === "http:"
    ? publicUrl.origin
    : undefined

const configuredImage = site.previewImageUrl.trim()
const image = URL.canParse(configuredImage) ? new URL(configuredImage) : undefined
const previewImage = image?.protocol === "https:" && !image.username && !image.password && !image.search && !image.hash
    ? image.href
    : undefined

if (import.meta.server && configuredImage && !previewImage) {
    console.warn("NUXT_PUBLIC_SITE_PREVIEW_IMAGE_URL must be a public HTTPS URL without credentials, a query, or a fragment.")
}
if (import.meta.server && !previewOrigin) {
    console.warn("Site previews omit the page URL unless NUXT_PUBLIC_BASE_URL or the request provides a valid HTTP(S) origin.")
}

const sitePreview = computed(() => {
    const path = sitePath.value
    if (path !== "/feed" && path !== "/feed/home" && path !== "/about") return undefined

    return {
        title: path === "/about" ? aboutTitle : previewBrand,
        description: site.description.trim() || "A self-hosted forum powered by ClassicForum.",
        url: previewOrigin ? new URL(path, previewOrigin).href : undefined,
    }
})

useSeoMeta({
    title: () => sitePath.value === "/about" ? aboutTitle : site.title,
    robots: { index: true },
    description: () => sitePreview.value?.description,
    ogSiteName: site.title,
    ogType: () => sitePreview.value ? "website" : undefined,
    ogTitle: () => sitePreview.value?.title,
    ogDescription: () => sitePreview.value?.description,
    ogUrl: () => sitePreview.value?.url,
    ogImage: () => sitePreview.value ? previewImage : undefined,
    twitterCard: () => sitePreview.value ? (previewImage ? "summary_large_image" : "summary") : undefined,
    twitterTitle: () => sitePreview.value?.title,
    twitterDescription: () => sitePreview.value?.description,
    twitterImage: () => sitePreview.value ? previewImage : undefined,
})

const appUnavailable = computed(() => route.path === "/unavailable")
if (!appUnavailable.value) {
    await callOnce("app.settings", () => settings.refresh())
}

const colorMode = computed(() => {
    const appearance = settings.app.appearance
    const preference = userSettings.preferences.ui.colorMode
    return appearance.allowModeSwitch && preference !== "default"
        ? preference
        : appearance.mode
})

function relativeLuminance(color: string) {
    const channel = (offset: number) => {
        const value = Number.parseInt(color.slice(offset, offset + 2), 16) / 255
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    }
    const red = channel(1)
    const green = channel(3)
    const blue = channel(5)
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function contrastRatio(first: string, second: string) {
    const firstLuminance = relativeLuminance(first)
    const secondLuminance = relativeLuminance(second)
    return (Math.max(firstLuminance, secondLuminance) + 0.05) / (Math.min(firstLuminance, secondLuminance) + 0.05)
}

const viewportUnit = ref("1vh")
const rootStyle = computed(() => {
    const colors = settings.app.appearance.colors
    const textColor = (background: string) => contrastRatio(background, colors.dark) >= contrastRatio(background, colors.light)
        ? colors.dark
        : colors.light
    return [
        `--vh: ${viewportUnit.value}`,
        `--light-base: ${colors.light}`,
        `--dark-base: ${colors.dark}`,
        `--primary: ${colors.primary}`,
        `--primary-contrast: ${textColor(colors.primary)}`,
        `--secondary: ${colors.secondary}`,
        `--secondary-contrast: ${textColor(colors.secondary)}`,
        `--link: ${colors.link}`,
        `--link-alt: ${colors.linkAlt}`,
        `--info: ${colors.info}`,
        `--info-alt: ${colors.infoAlt}`,
        `--success: ${colors.success}`,
        `--success-alt: ${colors.successAlt}`,
        `--warning: ${colors.warning}`,
        `--warning-alt: ${colors.warningAlt}`,
        `--danger: ${colors.danger}`,
        `--danger-alt: ${colors.dangerAlt}`,
    ].join("; ")
})
useHead({ htmlAttrs: { style: rootStyle, "data-color-mode": colorMode } })

let showLogin = ref(false)
events.subscribe(Trigger.toggleLogin, () => showLogin.value = !showLogin.value)

let showUserManager = ref(false)
events.subscribe(Trigger.toggleUserManager, () => showUserManager.value = !showUserManager.value)

const showFeedback = ref(false)
events.subscribe(Trigger.toggleFeedback, () => showFeedback.value = !showFeedback.value)

let showPopup = ref(false)
const popupTitle = ref<string>("")
const popupMessage = ref<string>("")
const handlingPopup = ref(false)
const popupOnAccept = ref<() => any>(() => {})

events.subscribe(Trigger.showPopup, (payload: any) => {
    popupTitle.value = payload.title
    popupMessage.value = payload.message
    popupOnAccept.value = payload.accept
    showPopup.value = true
})

async function popupAccept() {
    try {
        handlingPopup.value = true
        await popupOnAccept.value()
        showPopup.value = false
    }
    finally {
        handlingPopup.value = false
    }
}

function closePopup() {
    showPopup.value = false
}

if (ENV.isClient()) {
    const updateViewportUnit = () => viewportUnit.value = `${window.innerHeight * 0.01}px`
    updateViewportUnit()
    window.addEventListener("resize", updateViewportUnit)
}
</script>

<template>
    <NuxtLayout v-if="appUnavailable">
        <NuxtPage />
    </NuxtLayout>
    <template v-else>
        <NuxtLoadingIndicator />
        <Navbar />
        <OverlayTransition>
            <Login v-show="showLogin" :visible="showLogin" />
        </OverlayTransition>
        <Reporter />
        <OverlayTransition>
            <Popup v-if="showPopup" :loading="handlingPopup" :title="popupTitle" :accept="{ action: popupAccept }" :decline="{ action: closePopup }">
                {{ popupMessage }}
            </Popup>
        </OverlayTransition>
        <SetupTutorial />
        <OverlayTransition>
            <UserManager :visible="showUserManager" @close="showUserManager = false" />
        </OverlayTransition>
        <OverlayTransition>
            <Window v-if="settings.app.misc.feedback.enabled && showFeedback" title="Submit Feedback" icon="fa-solid fa-keyboard" width="40rem" @close="showFeedback = false">
                <Feedback placeholder="Tell us what you think..." @submit="showFeedback = false" />
            </Window>
        </OverlayTransition>
        <NuxtLayout>
            <NuxtPage />
        </NuxtLayout>
        <Hints />
    </template>
</template>

<style lang="scss">
main.page {
    height: calc(100vh - 40px);
    height: calc(var(--vh, 1vh) * 100 - 40px);
    background-color: var(--light-1);
    overflow-x: hidden;
    overflow-y: auto;

    > article, > section {
        flex: 1 1;
    }
}

.swap-enter-active,
.swap-leave-active {
        transition:
                opacity var(--motion-duration-fast) var(--motion-easing-out),
                filter var(--motion-duration-fast) var(--motion-easing-out);
}

.swap-leave-to,
.swap-enter-from {
    opacity: 0;
    filter: blur(0.25rem);
}

</style>