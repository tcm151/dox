<script setup lang="ts">
const props = defineProps<{
    mode?: "default" | "in-out" | "out-in"
    speed?: number
    group?: boolean
}>()

type VerticalSpacing = Pick<CSSStyleDeclaration, "marginTop" | "marginBottom" | "paddingTop" | "paddingBottom">

const enterSpacing = new WeakMap<HTMLElement, VerticalSpacing>()
const collapsedSpacing: VerticalSpacing = {
    marginTop: "0px",
    marginBottom: "0px",
    paddingTop: "0px",
    paddingBottom: "0px",
}

function getVerticalSpacing(panel: HTMLElement): VerticalSpacing {
    const style = getComputedStyle(panel)
    return {
        marginTop: style.marginTop,
        marginBottom: style.marginBottom,
        paddingTop: style.paddingTop,
        paddingBottom: style.paddingBottom,
    }
}

function setVerticalSpacing(panel: HTMLElement, spacing: VerticalSpacing) {
    panel.style.setProperty("margin-top", spacing.marginTop, "important")
    panel.style.setProperty("margin-bottom", spacing.marginBottom, "important")
    panel.style.setProperty("padding-top", spacing.paddingTop, "important")
    panel.style.setProperty("padding-bottom", spacing.paddingBottom, "important")
}

function clearTransitionStyles(element: Element) {
    const panel = element as HTMLElement
    panel.style.height = ""
    panel.style.overflow = ""
    panel.style.marginTop = ""
    panel.style.marginBottom = ""
    panel.style.paddingTop = ""
    panel.style.paddingBottom = ""
    panel.style.removeProperty("--collapse-transition-speed")
    // Keep cached spacing in case a cancelled transition restarts without beforeEnter.
}

function getHeight(panel: HTMLElement) {
    const style = getComputedStyle(panel)
    const renderedHeight = panel.getBoundingClientRect().height
    if (style.boxSizing === "border-box") return renderedHeight

    const verticalPadding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom)
    const verticalBorder = Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth)
    return Math.max(0, renderedHeight - verticalPadding - verticalBorder)
}

function applySpeed(panel: HTMLElement) {
    if (props.speed !== undefined) {
        panel.style.setProperty("--collapse-transition-speed", `${props.speed}ms`)
    }
}

function beforeEnter(element: Element) {
    const panel = element as HTMLElement
    enterSpacing.set(panel, getVerticalSpacing(panel))
    applySpeed(panel)
    panel.style.height = "0px"
    setVerticalSpacing(panel, collapsedSpacing)
    panel.style.overflow = "hidden"
    void panel.offsetHeight
}

function enter(element: Element) {
    const panel = element as HTMLElement
    const spacing = enterSpacing.get(panel) ?? getVerticalSpacing(panel)
    enterSpacing.set(panel, spacing)

    const duration = panel.style.getPropertyValue("transition-duration")
    const durationPriority = panel.style.getPropertyPriority("transition-duration")
    panel.style.setProperty("transition-duration", "0s")
    setVerticalSpacing(panel, spacing)
    panel.style.height = "auto"
    const height = getHeight(panel)
    panel.style.height = "0px"
    setVerticalSpacing(panel, collapsedSpacing)
    void panel.offsetHeight
    if (duration) panel.style.setProperty("transition-duration", duration, durationPriority)
    else panel.style.removeProperty("transition-duration")

    requestAnimationFrame(() => {
        panel.style.height = `${height}px`
        setVerticalSpacing(panel, spacing)
    })
}

function beforeLeave(element: Element) {
    const panel = element as HTMLElement
    applySpeed(panel)
    panel.style.height = `${getHeight(panel)}px`
    panel.style.overflow = "hidden"
    void panel.offsetHeight
}

function leave(element: Element) {
    const panel = element as HTMLElement
    panel.style.height = "0px"
    setVerticalSpacing(panel, collapsedSpacing)
}

</script>

<template>
    <Transition
        v-if="!props.group"
        name="collapse-height"
        :mode="props.mode"
        @before-enter="beforeEnter"
        @enter="enter"
        @after-enter="clearTransitionStyles"
        @enter-cancelled="clearTransitionStyles"
        @before-leave="beforeLeave"
        @leave="leave"
        @after-leave="clearTransitionStyles"
        @leave-cancelled="clearTransitionStyles"
    >
        <slot />
    </Transition>
    <TransitionGroup
        v-else
        name="collapse-height"
        @before-enter="beforeEnter"
        @enter="enter"
        @after-enter="clearTransitionStyles"
        @enter-cancelled="clearTransitionStyles"
        @before-leave="beforeLeave"
        @leave="leave"
        @after-leave="clearTransitionStyles"
        @leave-cancelled="clearTransitionStyles"
    >
        <slot />
    </TransitionGroup>
</template>

<style scoped lang="scss">
:global(.collapse-height-enter-active),
:global(.collapse-height-leave-active) {
    transition:
        height var(--collapse-transition-speed, var(--motion-duration-lazy)) var(--motion-easing-expand),
        margin-top var(--collapse-transition-speed, var(--motion-duration-lazy)) var(--motion-easing-expand),
        margin-bottom var(--collapse-transition-speed, var(--motion-duration-lazy)) var(--motion-easing-expand),
        padding-top var(--collapse-transition-speed, var(--motion-duration-lazy)) var(--motion-easing-expand),
        padding-bottom var(--collapse-transition-speed, var(--motion-duration-lazy)) var(--motion-easing-expand);
}
</style>