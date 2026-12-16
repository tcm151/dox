<script setup lang="ts">
const props = withDefaults(defineProps<{
    icon?: string
    title?: string
    width?: string
    height?: string
    visible?: boolean
}>(), {
    visible: true,
})
const visible = computed(() => props.visible)

const emit = defineEmits<{
    (event: 'close'): void
}>()

const maxWidth = ref(`${Number.POSITIVE_INFINITY}px`)
const maxHeight = ref(`${Number.POSITIVE_INFINITY}px`)
const overlay = useTemplateRef<HTMLElement>("overlay")
const titleId = useId()
const closeLabel = computed(() => `Close ${props.title ?? "window"}`)
const returnFocus = ref<HTMLElement | null>(null)

function keepFocusInside(event: KeyboardEvent) {
    trapTabFocus(overlay.value, event)
}

watch(visible, async (isVisible) => {
    if (!ENV.isClient()) return
    await nextTick()

    if (isVisible) {
        returnFocus.value = document.activeElement instanceof HTMLElement ? document.activeElement : null
        const first = getFocusableElements(overlay.value)[0]
        if (first) first.focus()
        else overlay.value?.focus()
        return
    }

    const previousFocus = returnFocus.value
    returnFocus.value = null
    if (previousFocus?.isConnected) previousFocus.focus()
}, { immediate: true })

function getViewportSize() {
    const viewport = window.visualViewport
    if (viewport && Number.isFinite(viewport.width) && Number.isFinite(viewport.height)) {
        return { width: viewport.width, height: viewport.height }
    }
    return { width: window.innerWidth, height: window.innerHeight }
}

function resizePopup() {
    const vp = getViewportSize()
    maxWidth.value = `calc(${vp.width}px - 2rem)`
    maxHeight.value = `calc(${vp.height}px - 2rem)`
}

if (ENV.isClient()) {
    resizePopup()
    window.visualViewport?.addEventListener('resize', resizePopup)
    window.addEventListener('resize', resizePopup) // fallback path
}

onBeforeUnmount(() => {
    if (!ENV.isClient()) return
    window.visualViewport?.removeEventListener('resize', resizePopup)
    window.removeEventListener('resize', resizePopup)
    if (visible.value && returnFocus.value?.isConnected) returnFocus.value.focus()
})
</script>

<template>
    <aside
        ref="overlay"
        v-show="visible"
        class="background column center"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="props.title ? titleId : undefined"
        :aria-label="props.title ? undefined : 'Dialog'"
        tabindex="-1"
        @keydown="keepFocusInside"
    >
        <div class="window box br-large column" :class="{ 'fixed-height': height }" ref="window" :style="{ width: width, height: height, maxWidth: maxWidth, maxHeight: maxHeight }">
            <header class="title-bar row between g-4">
                <div class="left row inline g-2 px-3 py-2">
                    <i v-if="props.icon" :class="`fa-solid ${props.icon}`"></i>
                    <h1 v-if="props.title" :id="titleId" class="title">{{ props.title }}</h1>
                </div>
                <button type="button" class="close px-3" :aria-label="closeLabel" @click="emit('close')">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </header>
            <section class="window-slot border-subtle column p-4">
                <slot />
            </section>
        </div>
        <!-- <div class="filler" /> -->
    </aside>
</template>

<style scoped lang="scss">
aside.background {
    top: 0;
    left: 0;
    position: absolute;
    width: 100vw;
    height: 100vh;
    z-index: 9999;
    overflow: hidden;
    backdrop-filter: blur(0.5rem);
}

div.window {
    width: min-content;
}

div.window.fixed-height {
    min-height: 0;
}

div.window.fixed-height > section.window-slot {
    flex: 1 1 auto;
    min-height: 0;
}

header.title-bar {
    color: var(--primary-contrast);
    background-color: var(--primary);
    border-top-left-radius: 0.5rem;
    border-top-right-radius: 0.5rem;
    user-select: none;

    div.left {
        i {
            font-size: 1.25rem;
        }
    }

    button.close {
        display: grid;
        place-items: center;
        color: var(--primary-contrast);
        background-color: transparent;

        i {
            font-size: 1.5rem;
        }
    }
    
    button.close:hover {
        border-radius: 0;
        border-top-right-radius: 0.5rem;
        color: var(--danger-contrast);
        background-color: var(--danger);
    }
}

section.window-slot {
    border-radius: 0 0 0.5rem 0.5rem;
    background-color: var(--secondary-0);
    overflow-y: auto;
}

div.filler {
    height: 10%;
}
</style>