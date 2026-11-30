<script setup lang="ts">
const props = withDefaults(defineProps<{
    visible?: boolean
    title?: string
    width?: string
    height?: string
    loading?: boolean
    accept: { label?: string, action: Function }
    decline: { label?: string, action: Function }
}>(), {
    visible: true,
})

const dialog = useTemplateRef<HTMLDialogElement>("dialog")
const titleId = useId()

function keepFocusInside(event: KeyboardEvent) {
    if (event.key !== "Tab") return

    const element = dialog.value
    if (!element) return

    const focusable = Array.from(element.querySelectorAll<HTMLElement>(
        'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'
    )).filter(item => item.getClientRects().length > 0 && getComputedStyle(item).visibility !== "hidden")

    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (!first || !last) return

    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
    }
    else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
    }
}

watch(() => props.visible, async (visible) => {
    await nextTick()
    const element = dialog.value
    if (!element) return

    if (visible && !element.open) element.showModal()
}, { immediate: true })

onBeforeUnmount(() => {
    if (dialog.value?.open) dialog.value.close()
})
</script>

<template>
    <dialog
        ref="dialog"
        class="overlay column center"
        :aria-labelledby="title ? titleId : undefined"
        :aria-label="title ? undefined : 'Confirmation'"
        @keydown="keepFocusInside"
        @cancel.prevent="decline.action()"
    >
        <section class="window box br-medium p-5" :style="{ width }">
            <header v-if="title">
                <h1 :id="titleId">{{ title }}</h1>
            </header>
            <div class="slot field g-2 py-4">
                <slot />
            </div>
            <div class="row wrap g-2">
                <ButtonSpinner class="success f-2 b-0" :loading="loading" @click="accept.action()">
                    {{ accept.label ?? "Yes" }}
                </ButtonSpinner>
                <button class="danger f-1" @click="decline.action()">
                    {{ decline.label ?? "No" }}
                </button>
            </div>
        </section>
        <div class="filler" aria-hidden="true" />
    </dialog>
</template>

<style scoped lang="scss">
dialog.overlay[open] {
    top: 0;
    left: 0;
    position: fixed;
    display: flex;
    width: 100vw;
    height: 100vh;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: 0;
    border: 0;
    color: inherit;
    background: transparent;
    backdrop-filter: blur(0.5rem);
}

dialog.overlay::backdrop {
    background: transparent;
}

section.window {
    max-width: calc(100vw - 2rem);
    max-height: calc(100vh - 2rem);
    overflow-y: auto;
    box-shadow: 0.25rem 0.5rem 1rem -0.25rem $white-3, 0 0 0.33rem 1px $white-3;

    h1 {
        font-size: 1.5rem;
    }
}

div.filler {
    height: 20%;
    flex-shrink: 0;
}

.slot {
    max-height: 100%;
    overflow-y: hidden;
}

</style>