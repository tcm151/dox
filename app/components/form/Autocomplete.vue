<script setup lang="ts">
type AutocompleteOption = string | {
    label: string
    value: string
}

const MAX_DROPDOWN_HEIGHT_REM = 20

const props = defineProps<{
    modelValue: string
    options: AutocompleteOption[]
    mode: "search" | "select"
    wide?: boolean
    invalid?: boolean
    maxOptions?: number
    loading?: boolean
}>()

const emit = defineEmits<{
    (event: "update:modelValue", value: string): void
    (event: "select", value: string): void
    (event: "enter"): void
}>()

defineOptions({ inheritAttrs: false })

const input = ref<HTMLInputElement>()
const container = ref<HTMLDivElement>()
const dropdown = ref<HTMLElement>()
const opensAbove = ref(false)
const activeIndex = ref(-1)
const isFocused = ref(false)
const optionsDismissed = ref(false)
const horizontalOffset = ref(0)
const maxDropdownHeight = ref(0)
const visibleOptions = computed(() => props.options
    .slice(0, Math.max(0, props.maxOptions ?? 10))
    .map(option => typeof option === "string" ? { label: option, value: option } : option))

const showOptions = computed(() => {
    if (optionsDismissed.value || !isFocused.value) return false
    return props.mode === "select" || props.modelValue.length > 0
})

function getVerticalClipBounds() {
    let top = 0
    let bottom = window.innerHeight
    let parent = container.value?.parentElement

    while (parent) {
        const overflowY = window.getComputedStyle(parent).overflowY
        if (["auto", "scroll", "hidden", "clip"].includes(overflowY)) {
            const bounds = parent.getBoundingClientRect()
            const clipTop = bounds.top + parent.clientTop
            top = Math.max(top, clipTop)
            bottom = Math.min(bottom, clipTop + parent.clientHeight)
        }
        parent = parent.parentElement
    }

    return { top, bottom }
}

function updatePlacement() {
    if (!input.value) {
        return
    }

    const bounds = input.value.getBoundingClientRect()
    const clipBounds = getVerticalClipBounds()
    const spaceAbove = Math.max(0, bounds.top - clipBounds.top)
    const spaceBelow = Math.max(0, clipBounds.bottom - bounds.bottom)
    const preferredHeight = MAX_DROPDOWN_HEIGHT_REM * Number.parseFloat(window.getComputedStyle(document.documentElement).fontSize)
    opensAbove.value = spaceBelow < preferredHeight && spaceAbove > 0
    const availableSpace = opensAbove.value ? spaceAbove : spaceBelow
    maxDropdownHeight.value = Math.max(0, Math.min(preferredHeight, availableSpace) - 4)

    if (!props.wide) {
        horizontalOffset.value = 0
        return
    }

    nextTick(() => {
        const containerBounds = container.value?.getBoundingClientRect()
        const dropdownBounds = dropdown.value?.getBoundingClientRect()
        if (!containerBounds || !dropdownBounds) {
            horizontalOffset.value = 0
            return
        }

        const viewportPadding = 8
        const right = containerBounds.left + dropdownBounds.width
        horizontalOffset.value = containerBounds.left < viewportPadding
            ? viewportPadding - containerBounds.left
            : right > window.innerWidth - viewportPadding
                ? window.innerWidth - viewportPadding - right
                : 0
    })
}

function updateQuery(event: Event) {
    optionsDismissed.value = false
    emit("update:modelValue", (event.currentTarget as HTMLInputElement).value)
}

function selectOption(value: string) {
    activeIndex.value = -1
    optionsDismissed.value = true
    emit("select", value)
}

function handleFocus() {
    isFocused.value = true
    optionsDismissed.value = false
    nextTick(updatePlacement)
}

function handleBlur() {
    isFocused.value = false
}

function handleClick() {
    optionsDismissed.value = false
    nextTick(updatePlacement)
}

function handleKeydown(event: KeyboardEvent) {
    if (event.key === "ArrowDown" && showOptions.value && visibleOptions.value.length > 0) {
        event.preventDefault()
        activeIndex.value = activeIndex.value < 0
            ? 0
            : Math.min(activeIndex.value + 1, visibleOptions.value.length - 1)
    }
    else if (event.key === "ArrowUp" && showOptions.value && visibleOptions.value.length > 0) {
        event.preventDefault()
        activeIndex.value = activeIndex.value < 0
            ? visibleOptions.value.length - 1
            : Math.max(activeIndex.value - 1, 0)
    }
    else if (event.key === "Enter") {
        event.preventDefault()
        const activeOption = visibleOptions.value[activeIndex.value]
        if (activeOption) {
            selectOption(activeOption.value)
        }
        else {
            emit("enter")
        }
    }
}

watch(() => props.options, () => {
    activeIndex.value = -1
    updatePlacement()
}, { flush: "post" })
watch(() => [props.loading, props.maxOptions, props.wide], updatePlacement, { flush: "post" })
watch(() => props.modelValue, updatePlacement, { flush: "post" })

onMounted(() => {
    window.addEventListener("resize", updatePlacement)
    window.addEventListener("scroll", updatePlacement, true)
})

onBeforeUnmount(() => {
    window.removeEventListener("resize", updatePlacement)
    window.removeEventListener("scroll", updatePlacement, true)
})
</script>

<template>
    <div ref="container" class="autocomplete">
        <input
            ref="input"
            v-bind="$attrs"
            :type="mode === 'search' ? 'search' : 'text'"
            :value="modelValue"
            @input="updateQuery"
            @focus="handleFocus"
            @blur="handleBlur"
            @click="handleClick"
            @keydown="handleKeydown"
            @keyup.enter.stop
        />
        <aside
            v-if="showOptions"
            ref="dropdown"
            :class="{ above: opensAbove, invalid, wide }"
            :style="{ maxHeight: `${maxDropdownHeight}px`, transform: wide ? `translateX(${horizontalOffset}px)` : undefined }"
        >
            <div v-if="loading" class="match px-3 py-2" role="status">Loading options...</div>
            <div v-else-if="!visibleOptions.length" class="match px-3 py-2" role="status">No matching results.</div>
            <template v-else>
                <div
                    v-for="(option, index) in visibleOptions"
                    :key="option.value"
                    class="match clickable px-3 py-2"
                    :class="{ selected: activeIndex === index }"
                    tabindex="0"
                    @mousedown.prevent="selectOption(option.value)"
                    @keyup.enter.prevent="selectOption(option.value)"
                >
                    {{ option.label }}
                </div>
            </template>
        </aside>
    </div>
</template>

<style scoped lang="scss">
.autocomplete {
    position: relative;
    display: flex;
    flex-direction: column;

    aside {
        top: 2rem;
        width: stretch;
        position: absolute;
        z-index: 1;
        max-height: 20rem;
        overflow-y: auto;
        background-color: var(--secondary-1);
        border-radius: 0 0 0.25rem 0.25rem;
        border: 2px solid var(--link);
        border-top: 2px dashed var(--secondary-2);

        &.wide {
            width: max-content;
            min-width: 100%;
            max-width: calc(100vw - 1rem);
        }

        &.invalid {
            border-color: var(--danger);
            border-top-color: var(--secondary-2);
        }

        &.above {
            top: auto;
            bottom: 2rem;
            border-top: 2px solid var(--link);
            border-bottom: 2px dashed var(--secondary-2);
            border-radius: 0.25rem 0.25rem 0 0;

            &.invalid {
                border-color: var(--danger);
                border-top-color: var(--danger);
                border-bottom-color: var(--secondary-2);
            }
        }
    }

    .match {
        font-size: 0.8rem;
        font-weight: var(--fw-normal);
        overflow-wrap: anywhere;

        &:hover {
            background-color: var(--secondary-2);
        }

        &.selected {
            outline: 2px solid var(--link);
        }
    }
}
</style>
