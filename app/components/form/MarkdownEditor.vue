<script setup lang="ts">
defineOptions({ inheritAttrs: false })

type Tool = {
    label: string
    icon?: string
    text?: string
    title: string
    action: () => void
}

type Cursor = {
    value: string
    start: number
    end: number
    selection: string
    line: {
        start: number
        end: number
    }
}

type ViewportBounds = {
    top: number
    left: number
    width: number
    height: number
}

type PageScroll = {
    container: HTMLElement | null
    top: number
    left: number
    windowX: number
    windowY: number
}

const props = defineProps<{
    label?: string
    tip?: string
    rows?: string | number
    maxLength?: number
    placeholder?: string
    disabled?: boolean
    spellcheck?: boolean
    bounded?: boolean
    autofocus?: boolean
    preview?: boolean
}>()

const content = defineModel<string>({ default: "" })
const textarea = useTemplateRef<HTMLTextAreaElement>("textarea")
const previewSurface = useTemplateRef<HTMLElement>("previewSurface")
const editor = useTemplateRef<HTMLDivElement>("editor")
const textareaId = useId()
const isFullscreen = ref(false)
const viewportBounds = ref<ViewportBounds>({ top: 0, left: 0, width: 0, height: 0 })
const fullscreenStyle = computed(() => ({
    top: `${viewportBounds.value.top}px`,
    left: `${viewportBounds.value.left}px`,
    width: `${viewportBounds.value.width}px`,
    height: `${viewportBounds.value.height}px`,
}))
const pageScroll = ref<PageScroll | null>(null)
const bodyOverflow = ref<string | null>(null)
const focusBeforeFullscreen = ref<HTMLElement | null>(null)
let fullscreenAnimation: Animation | null = null
let fullscreenScrollProgress = 0

const isPreviewing = ref(false)
const isFinding = ref(false)
const findPanel = useTemplateRef<HTMLElement>("findPanel")
const findInput = useTemplateRef<HTMLInputElement>("findInput")
const findText = ref("")
const replacementText = ref("")
const matchOffset = ref(0)
const replacementTooLong = ref(false)
const findHighlightRects = shallowRef<DOMRect[]>([])
const findHighlightViewport = shallowRef({ left: 0, top: 0, width: 0, height: 0, scrollLeft: 0, scrollTop: 0 })
const matches = computed(() => findTextMatches(content.value, findText.value))
const matchIndex = computed(() => {
    const index = matches.value.findIndex(match => match.start >= matchOffset.value)
    return index === -1 ? 0 : index
})
const activeMatch = computed(() => matches.value[matchIndex.value])
const matchStatus = computed(() => {
    if (!findText.value) return "Enter text to find."
    if (!matches.value.length) return "No matches."
    return `${matchIndex.value + 1} of ${matches.value.length} ${matches.value.length === 1 ? "match" : "matches"}`
})

watch([findText, replacementText, content], () => {
    replacementTooLong.value = false
})
watch(findText, () => {
    const match = activeMatch.value
    if (match) revealFindRange(match.start, match.end)
}, { flush: "post" })
watch([isFinding, activeMatch, isFullscreen], updateFindHighlight, { flush: "post" })
watch([isFinding, textarea], ([finding, input], _, onCleanup) => {
    if (!finding || !input) return

    const observer = new ResizeObserver(updateFindHighlight)
    observer.observe(input)
    onCleanup(() => observer.disconnect())
}, { flush: "post" })

onMounted(() => {
    if (props.autofocus) textarea.value?.focus({ preventScroll: true })
})

const tools: Tool[] = [
    { label: "Bold", icon: "fa-bold", title: "Bold", action: applyBold },
    { label: "Italic", icon: "fa-italic", title: "Italic", action: applyItalic },
    { label: "Strikethrough", icon: "fa-strikethrough", title: "Strikethrough", action: applyStrikethrough },
    { label: "Code", icon: "fa-code", title: "Inline Code", action: applyInlineCode },
    { label: "Spoiler", icon: "fa-eye-slash", title: "Spoiler", action: applySpoiler },
    { label: "Heading 1", text: "H1", title: "Heading 1", action: () => applyHeading(1) },
    { label: "Heading 2", text: "H2", title: "Heading 2", action: () => applyHeading(2) },
    { label: "Heading 3", text: "H3", title: "Heading 3", action: () => applyHeading(3) },
    { label: "Quote", icon: "fa-quote-right", title: "Quote", action: applyQuote },
    { label: "Codeblock", icon: "fa-file-code", title: "Codeblock", action: applyCodeBlock },
    { label: "Bulleted List", icon: "fa-list-ul", title: "Bulleted List", action: applyBulletedList },
    { label: "Numbered List", icon: "fa-list-ol", title: "Numbered List", action: applyNumberedList },
    { label: "Link", icon: "fa-link", title: "Link", action: applyLink },
    { label: "Image", icon: "fa-image", title: "Image", action: applyImage },
    { label: "Row", icon: "fa-table-columns", title: "Row", action: applyRow },
    { label: "Horizontal Rule", icon: "fa-minus", title: "Horizontal Rule", action: applyHorizontalRule },
]

async function togglePreview() {
    const showPreview = !isPreviewing.value
    const current = showPreview ? textarea.value : previewSurface.value
    if (isFullscreen.value && current) {
        const range = current.scrollHeight - current.clientHeight
        if (range > 0) fullscreenScrollProgress = Math.min(1, Math.max(0, current.scrollTop / range))
    }

    isPreviewing.value = showPreview
    if (showPreview) isFinding.value = false
    if (!isFullscreen.value) return

    await nextTick()
    if (!isFullscreen.value || isPreviewing.value !== showPreview) return
    const target = showPreview ? previewSurface.value : textarea.value
    if (target) target.scrollTop = fullscreenScrollProgress * (target.scrollHeight - target.clientHeight)
}

async function openFind() {
    if (!isFinding.value) matchOffset.value = toContentOffset(content.value, textarea.value?.selectionStart ?? 0)
    replacementTooLong.value = false
    isFinding.value = true
    await nextTick()
    focusFindInput()
    const match = activeMatch.value
    if (match) revealFindRange(match.start, match.end)
}

function focusFindInput() {
    findInput.value?.focus()
    findInput.value?.select()
}

function closeFind() {
    isFinding.value = false
    textarea.value?.focus({ preventScroll: true })
}

function measureFindRange(input: HTMLTextAreaElement, start: number, end: number) {
    // Measure the unbroken text so the highlight follows the textarea's soft wraps.
    const style = getComputedStyle(input)
    const mirror = document.createElement("div")
    Object.assign(mirror.style, {
        position: "fixed",
        top: "0",
        left: "0",
        visibility: "hidden",
        boxSizing: "border-box",
        width: `${input.clientWidth}px`,
    })
    for (const property of [
        "padding", "font", "line-height", "letter-spacing", "word-spacing", "tab-size",
        "direction", "text-align", "text-indent", "white-space", "overflow-wrap", "word-break",
    ]) {
        mirror.style.setProperty(property, style.getPropertyValue(property))
    }

    const length = input.value.length
    const offset = Math.min(start, length)
    const text = document.createTextNode(offset === length ? `${input.value}\u200b` : input.value)
    mirror.append(text)
    document.body.append(mirror)
    const range = document.createRange()
    range.setStart(text, offset)
    range.setEnd(text, Math.max(offset + 1, Math.min(end, length)))
    const bounds = mirror.getBoundingClientRect()
    const rects = Array.from(range.getClientRects(), rect =>
        new DOMRect(rect.left - bounds.left, rect.top - bounds.top, rect.width, rect.height),
    )
    mirror.remove()
    return rects
}

function updateFindHighlight() {
    const input = textarea.value
    const match = activeMatch.value
    findHighlightRects.value = isFinding.value && input && match
        ? measureFindRange(input, toTextareaOffset(content.value, match.start), toTextareaOffset(content.value, match.end))
        : []
    syncFindHighlightViewport()
}

function syncFindHighlightViewport() {
    const input = textarea.value
    if (!isFinding.value || !input) return

    findHighlightViewport.value = {
        left: isFullscreen.value ? (input.offsetWidth - input.clientWidth) / 2 : input.clientLeft,
        top: input.clientTop,
        width: input.clientWidth,
        height: input.clientHeight,
        scrollLeft: input.scrollLeft,
        scrollTop: input.scrollTop,
    }
}

function revealFindRange(start: number, end = start) {
    const input = textarea.value
    if (!input) return

    input.setSelectionRange(toTextareaOffset(content.value, start), toTextareaOffset(content.value, end))
    const [line] = measureFindRange(input, input.selectionStart, input.selectionStart)
    if (!line) return

    const top = line.top
    if (top < input.scrollTop || top + line.height > input.scrollTop + input.clientHeight) {
        input.scrollTop = top - (input.clientHeight - line.height) / 2
    }

    if (isFullscreen.value) return

    const container = findScrollContainer(input)
    if (!container) return

    const viewport = window.visualViewport
    const viewportTop = viewport?.offsetTop ?? 0
    const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight)
    const scrollport = container === document.scrollingElement ? null : container.getBoundingClientRect()
    const containerTop = scrollport ? scrollport.top + container.clientTop : viewportTop
    const containerBottom = scrollport ? containerTop + container.clientHeight : viewportBottom
    const visibleTop = Math.max(viewportTop, containerTop, findPanel.value?.getBoundingClientRect().bottom ?? containerTop)
    const visibleBottom = Math.min(viewportBottom, containerBottom)
    const matchTop = input.getBoundingClientRect().top + input.clientTop + top - input.scrollTop
    const matchBottom = matchTop + line.height
    const style = getComputedStyle(input)
    if (matchTop < visibleTop) {
        container.scrollTop += matchTop - visibleTop - Number.parseFloat(style.paddingTop)
    }
    else if (matchBottom > visibleBottom) {
        container.scrollTop += matchBottom - visibleBottom + Number.parseFloat(style.paddingBottom)
    }
}

function moveMatch(direction: -1 | 1) {
    const count = matches.value.length
    if (!count) return

    const match = matches.value[(matchIndex.value + direction + count) % count]
    if (!match) return
    matchOffset.value = match.start
    revealFindRange(match.start, match.end)
}

async function replaceMatches(all: boolean) {
    const current = activeMatch.value
    if (!current) return

    const { updated, caret } = replaceTextMatches(content.value, all ? matches.value : [current], replacementText.value, current.start)
    if (props.maxLength !== undefined && updated.length > props.maxLength) {
        replacementTooLong.value = true
        return
    }

    content.value = updated
    matchOffset.value = caret
    await nextTick()
    const next = all ? undefined : activeMatch.value
    if (!matches.value.length) focusFindInput()
    revealFindRange(next?.start ?? caret, next?.end ?? caret)
}

function handleFindEnter(event: KeyboardEvent) {
    if (event.isComposing || props.disabled) return

    event.preventDefault()
    if (event.currentTarget === findInput.value) {
        moveMatch(event.shiftKey ? -1 : 1)
        return
    }
    void replaceMatches(false)
}

function getCursor(): Cursor {
    const value = content.value ?? ""
    const start = textarea.value?.selectionStart ?? value.length
    const end = textarea.value?.selectionEnd ?? value.length
    const nextLineBreak = value.indexOf("\n", end)

    return {
        value, start, end,
        selection: value.slice(start, end),
        line: {
            start: value.lastIndexOf("\n", Math.max(0, start - 1)) + 1,
            end: nextLineBreak === -1 ? value.length : nextLineBreak,
        },
    }
}

function replaceText(replaceStart: number, replaceEnd: number, replacement: string, nextStart: number, nextEnd = nextStart) {
    const value = content.value ?? ""
    content.value = `${value.slice(0, replaceStart)}${replacement}${value.slice(replaceEnd)}`
    queueMicrotask(() => {
        textarea.value?.focus()
        textarea.value?.setSelectionRange(nextStart, nextEnd)
    })
}

function togglePrefix(placeholder: string, transformation: (lines: string[]) => string[]) {
    const cursor = getCursor()
    const selection = cursor.value.slice(cursor.line.start, cursor.line.end) || placeholder
    const replacement = transformation(selection.split("\n")).join("\n")
    replaceText(cursor.line.start, cursor.line.end, replacement, cursor.line.start, cursor.line.start + replacement.length)
}

function toggleWrapper(prefix: string, suffix: string, placeholder: string) {
    const c = getCursor()
    const selectedIsWrapped = c.selection.startsWith(prefix)
        && c.selection.endsWith(suffix)
        && c.selection.length > prefix.length + suffix.length

    if (selectedIsWrapped) {
        const inner = c.selection.slice(prefix.length, c.selection.length - suffix.length)
        replaceText(c.start, c.end, inner, c.start, c.start + inner.length)
        return
    }

    const before = c.value.slice(c.start - prefix.length, c.start)
    const after = c.value.slice(c.end, c.end + suffix.length)

    if (c.start >= prefix.length && before === prefix && after === suffix) {
        const unwrappedStart = c.start - prefix.length
        replaceText(unwrappedStart, c.end + suffix.length, c.selection, unwrappedStart, unwrappedStart + c.selection.length)
        return
    }

    const inner = c.selection || placeholder
    const replacement = `${prefix}${inner}${suffix}`
    const innerStart = c.start + prefix.length
    replaceText(c.start, c.end, replacement, innerStart, innerStart + inner.length)
}

function applyBold() {
    toggleWrapper("**", "**", "bold text")
}

function applyItalic() {
    toggleWrapper("*", "*", "italic text")
}

function applyStrikethrough() {
    toggleWrapper("~~", "~~", "struck text")
}

function applyInlineCode() {
    toggleWrapper("`", "`", "code")
}

function applySpoiler() {
    toggleWrapper("[[", "]]", "spoiler text")
}

function applyQuote() {
    togglePrefix("Quote", (lines) => {
        const isQuoted = lines.every(line => line.startsWith("> ") || line.trim() === "")
        return lines.map(line => isQuoted ? line.replace("> ", "") : `> ${line || "Quote"}`)
    })
}

function applyBulletedList() {
    togglePrefix("List item", (lines) => {
        const isBulleted = lines.every(line => line.startsWith("- ") || line.trim() === "")
        return lines.map(line => isBulleted ? line.replace("- ", "") : `- ${line || "List item"}`)
    })
}

function applyHeading(level: number) {
    const marker = `${"#".repeat(level)} `
    togglePrefix(`Heading ${level}`, (lines) => {
        return lines.map(line => line.startsWith(marker) ? line.replace(/^#{1,6}\s/, "") : `${marker}${line.replace(/^#{1,6}\s/, "") || `Heading ${level}`}`)
    })
}

function applyNumberedList() {
    togglePrefix("List item", (lines) => {
        const isNumbered = lines.every(line => /^\d+\.\s/.test(line) || line.trim() === "")
        return lines.map((line, index) => isNumbered ? line.replace(/^\d+\.\s/, "") : `${index + 1}. ${line || "List item"}`)
    })
}

function applyCodeBlock() {
    const cursor = getCursor()
    const leadingBreak = cursor.start > 0 && cursor.value[cursor.start - 1] !== "\n" ? "\n" : ""
    const trailingBreak = cursor.end < cursor.value.length && cursor.value[cursor.end] !== "\n" ? "\n" : ""
    const inner = cursor.selection || "code"
    const replacement = `${leadingBreak}\`\`\`\n${inner}\n\`\`\`${trailingBreak}`
    const codeStart = cursor.start + leadingBreak.length + 4
    replaceText(cursor.start, cursor.end, replacement, codeStart, codeStart + inner.length)
}

function applyLink() {
    const cursor = getCursor()
    const label = cursor.selection || "link text"
    const url = "https://example.com"
    const replacement = `[${label}](${url})`
    const urlStart = cursor.start + label.length + 3
    replaceText(cursor.start, cursor.end, replacement, urlStart, urlStart + url.length)
}

function applyImage() {
    const cursor = getCursor()
    const alt = cursor.selection || "image description"
    const url = "https://example.com/image.png"
    const replacement = `![${alt}](${url})`
    const urlStart = cursor.start + alt.length + 4
    replaceText(cursor.start, cursor.end, replacement, urlStart, urlStart + url.length)
}

function applyHorizontalRule() {
    const cursor = getCursor()
    const leadingBreak = cursor.start > 0 && cursor.value[cursor.start - 1] !== "\n" ? "\n" : ""
    const trailingBreak = cursor.end < cursor.value.length && cursor.value[cursor.end] !== "\n" ? "\n" : ""
    const replacement = `${leadingBreak}---${trailingBreak}`
    const ruleEnd = cursor.start + leadingBreak.length + 3
    replaceText(cursor.start, cursor.end, replacement, ruleEnd)
}

function toggleMaximize() {
    void setFullscreen(!isFullscreen.value)
}

function findScrollContainer(element: HTMLElement | null): HTMLElement | null {
    let parent = element?.parentElement ?? null
    while (parent && parent !== document.body) {
        const overflowY = getComputedStyle(parent).overflowY
        if ((overflowY === "auto" || overflowY === "scroll") && parent.scrollHeight > parent.clientHeight) {
            return parent
        }
        parent = parent.parentElement
    }

    return document.scrollingElement instanceof HTMLElement ? document.scrollingElement : null
}

function updateFullscreenViewport() {
    const visualViewport = window.visualViewport
    if (visualViewport && Number.isFinite(visualViewport.width) && Number.isFinite(visualViewport.height)) {
        viewportBounds.value = {
            top: visualViewport.offsetTop,
            left: visualViewport.offsetLeft,
            width: visualViewport.width,
            height: visualViewport.height,
        }
        return
    }

    viewportBounds.value = { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight }
}

function startTrackingViewport() {
    updateFullscreenViewport()
    window.addEventListener("resize", updateFullscreenViewport)
    window.visualViewport?.addEventListener("resize", updateFullscreenViewport)
    window.visualViewport?.addEventListener("scroll", updateFullscreenViewport)
}

function stopTrackingViewport() {
    window.removeEventListener("resize", updateFullscreenViewport)
    window.visualViewport?.removeEventListener("resize", updateFullscreenViewport)
    window.visualViewport?.removeEventListener("scroll", updateFullscreenViewport)
}

function savePageState() {
    const container = findScrollContainer(editor.value)
    pageScroll.value = {
        container,
        top: container?.scrollTop ?? window.scrollY,
        left: container?.scrollLeft ?? window.scrollX,
        windowX: window.scrollX,
        windowY: window.scrollY,
    }
    bodyOverflow.value = document.body.style.overflow
    document.body.style.overflow = "hidden"
}

function restorePageState() {
    if (bodyOverflow.value !== null) {
        document.body.style.overflow = bodyOverflow.value
        bodyOverflow.value = null
    }

    const savedScroll = pageScroll.value
    if (savedScroll?.container?.isConnected) {
        savedScroll.container.scrollTop = savedScroll.top
        savedScroll.container.scrollLeft = savedScroll.left
    }
    if (savedScroll) window.scrollTo(savedScroll.windowX, savedScroll.windowY)
    pageScroll.value = null
}

async function setFullscreen(enabled: boolean) {
    if (fullscreenAnimation?.playState === "running" || fullscreenAnimation?.playState === "paused") {
        fullscreenAnimation.finish()
    }
    fullscreenAnimation = null

    const startBounds = editor.value?.getBoundingClientRect()
    const input = textarea.value
    const selection = input ? { start: input.selectionStart, end: input.selectionEnd } : null
    const activeElement = document.activeElement instanceof HTMLElement ? document.activeElement : null

    if (enabled) {
        fullscreenScrollProgress = 0
        focusBeforeFullscreen.value = activeElement
        savePageState()
        startTrackingViewport()
    }
    else {
        stopTrackingViewport()
    }

    isFullscreen.value = enabled
    await nextTick()

    const focusTarget = editor.value?.contains(activeElement)
        ? activeElement
        : enabled
            ? editor.value?.querySelector<HTMLElement>("button.maximize")
            : focusBeforeFullscreen.value
    if (focusTarget?.isConnected) focusTarget.focus({ preventScroll: true })
    if (input && selection) input.setSelectionRange(selection.start, selection.end)

    if (!enabled) {
        restorePageState()
        focusBeforeFullscreen.value = null
    }

    animateFullscreenBounds(startBounds)
}

function animateFullscreenBounds(startBounds?: DOMRect) {
    const target = editor.value
    if (!startBounds || !target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

    const endBounds = target.getBoundingClientRect()
    if (!startBounds.width || !startBounds.height || !endBounds.width || !endBounds.height) return

    const offsetX = startBounds.left - endBounds.left
    const offsetY = startBounds.top - endBounds.top
    const scaleX = startBounds.width / endBounds.width
    const scaleY = startBounds.height / endBounds.height
    if (Math.abs(offsetX) < 1 && Math.abs(offsetY) < 1 && Math.abs(scaleX - 1) < 0.01 && Math.abs(scaleY - 1) < 0.01) return

    fullscreenAnimation = target.animate(
        [
            {
                transformOrigin: "top left",
                transform: `translate(${offsetX}px, ${offsetY}px) scale(${scaleX}, ${scaleY})`,
            },
            { transformOrigin: "top left", transform: "none" },
        ],
        { duration: 256, easing: "ease-out" },
    )
    fullscreenAnimation.onfinish = () => {
        fullscreenAnimation = null
    }
}

function handleEditorKeydown(event: KeyboardEvent) {
    if (event.isComposing) return
    if (!props.disabled && !isPreviewing.value && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
        event.preventDefault()
        void openFind()
        return
    }
    if (isFinding.value && event.key === "Escape") {
        event.preventDefault()
        event.stopPropagation()
        closeFind()
        return
    }
    if (isFinding.value && event.key === "F3") {
        event.preventDefault()
        moveMatch(event.shiftKey ? -1 : 1)
        return
    }

    if (!isFullscreen.value) return
    if (event.key === "Escape") {
        event.preventDefault()
        event.stopPropagation()
        toggleMaximize()
        return
    }
    trapTabFocus(editor.value, event)
}

onBeforeUnmount(() => {
    if (!ENV.isClient()) return
    stopTrackingViewport()
    fullscreenAnimation?.cancel()
    fullscreenAnimation = null
    if (isFullscreen.value) restorePageState()
})

function applyRow() {
    const cursor = getCursor()
    const leadingBreak = cursor.start > 0 && cursor.value[cursor.start - 1] !== "\n" ? "\n" : ""
    const trailingBreak = cursor.end < cursor.value.length && cursor.value[cursor.end] !== "\n" ? "\n" : ""
    const inner = cursor.selection || "Column 1: Info here\nColumn 2: More info"
    const replacement = `${leadingBreak}<[\n${inner}\n]>${trailingBreak}`
    const rowStart = cursor.start + leadingBreak.length + 3
    replaceText(cursor.start, cursor.end, replacement, rowStart, rowStart + inner.length)
}

function handleKeydown(event: KeyboardEvent) {
    if (!event.metaKey && !event.ctrlKey) return

    if (event.key.toLowerCase() === "b") {
        event.preventDefault()
        applyBold()
    }
    else if (event.key.toLowerCase() === "i") {
        event.preventDefault()
        applyItalic()
    }
    else if (event.key.toLowerCase() === "k") {
        event.preventDefault()
        applyLink()
    }
}
</script>

<template>
    <Teleport to="body" :disabled="!isFullscreen">
        <div
            v-bind="isFullscreen ? { ...$attrs, class: undefined, style: undefined } : $attrs"
            ref="editor"
            class="field markdown-editor"
            :class="{ bounded, fullscreen: isFullscreen }"
            :style="isFullscreen ? fullscreenStyle : undefined"
            :role="isFullscreen ? 'dialog' : undefined"
            :aria-modal="isFullscreen ? 'true' : undefined"
            :aria-label="isFullscreen ? `${label ?? 'Markdown'} Editor` : undefined"
            :tabindex="isFullscreen ? -1 : undefined"
            @keydown="handleEditorKeydown"
        >
            <label v-if="label && !isFullscreen" :for="textareaId">{{ label }}</label>
            <header class="toolbar row inline wrap g-1 p-1">
                <button v-for="tool in tools" :key="tool.label" type="button" class="tool small p-0" :title="tool.title" :aria-label="tool.label" :disabled="disabled || isPreviewing" @mousedown.prevent @click.prevent="tool.action">
                    <i v-if="tool.icon" class="fa-solid" :class="tool.icon" aria-hidden="true"></i>
                    <span v-if="tool.text">{{ tool.text }}</span>
                </button>
                <button type="button" class="tool small p-0" :class="{ selected: isFinding }" title="Find and Replace" aria-label="Find and Replace" :aria-expanded="isFinding" :disabled="disabled || isPreviewing" @click="isFinding ? closeFind() : openFind()">
                    <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
                </button>
                <div class="row inline g-1 ml-auto">
                    <button v-if="preview" type="button" class="tool small p-0" :class="{ selected: isPreviewing }" :title="isPreviewing ? 'Show Markdown Source' : 'Preview Markdown'" aria-label="Preview Markdown" :aria-pressed="isPreviewing" :disabled="disabled" @click="togglePreview">
                        <i class="fa-solid" :class="isPreviewing ? 'fa-pen-to-square' : 'fa-eye'" aria-hidden="true"></i>
                    </button>
                    <button type="button" class="tool small maximize p-0" :title="isFullscreen ? 'Restore Editor' : 'Maximize Editor'" :aria-label="isFullscreen ? 'Restore Editor' : 'Maximize'" :aria-pressed="isFullscreen" :disabled="disabled" @mousedown.prevent @click="toggleMaximize">
                        <i class="fa-solid" :class="isFullscreen ? 'fa-compress' : 'fa-expand'" aria-hidden="true"></i>
                    </button>
                </div>
            </header>
            <section v-if="isFinding" ref="findPanel" class="find-panel box column g-1 p-2" :class="isFullscreen ? 'content-width mx-auto' : undefined" aria-label="Find and Replace">
                <div class="field row wrap inline g-1">
                    <input ref="findInput" v-model="findText" class="f-1 px-2 py-1" type="text" aria-label="Find" placeholder="Find" :disabled="disabled" @keydown.enter="handleFindEnter" />
                    <button type="button" class="small secondary" aria-label="Previous Match" title="Previous Match" :disabled="disabled || !matches.length" @click="moveMatch(-1)">
                        <i class="fa-solid fa-chevron-up" aria-hidden="true"></i>
                    </button>
                    <button type="button" class="small secondary" aria-label="Next Match" title="Next Match" :disabled="disabled || !matches.length" @click="moveMatch(1)">
                        <i class="fa-solid fa-chevron-down" aria-hidden="true"></i>
                    </button>
                    <button type="button" class="small secondary" aria-label="Close Find and Replace" title="Close Find and Replace" @click="closeFind">
                        <i class="fa-solid fa-xmark" aria-hidden="true"></i>
                    </button>
                </div>
                <div class="field row wrap inline g-1">
                    <input v-model="replacementText" class="f-1 px-2 py-1" type="text" aria-label="Replace With" placeholder="Replace With" :disabled="disabled" @keydown.enter="handleFindEnter" />
                    <button type="button" class="small secondary" :disabled="disabled || !matches.length" @click="replaceMatches(false)">Replace</button>
                    <button type="button" class="small secondary" :disabled="disabled || !matches.length" @click="replaceMatches(true)">Replace All</button>
                </div>
                <p class="text small" role="status">{{ matchStatus }}</p>
                <p v-if="replacementTooLong" class="warning" role="alert">This replacement would exceed the {{ maxLength }}-character limit.</p>
            </section>
            <div v-show="!isPreviewing" class="editor-source column">
                <textarea ref="textarea" :id="textareaId" :rows="rows ?? 8" :maxlength="maxLength" :placeholder="placeholder" :disabled="disabled" :spellcheck="spellcheck ?? true" :aria-label="isFullscreen || !label ? label ?? 'Markdown' : undefined" wrap="soft" v-model="content" @keydown="handleKeydown" @scroll="syncFindHighlightViewport" />
                <svg v-if="isFinding && findHighlightRects.length" class="find-highlight" aria-hidden="true" :width="findHighlightViewport.width" :height="findHighlightViewport.height" :style="{ left: `${findHighlightViewport.left}px`, top: `${findHighlightViewport.top}px` }">
                    <g :transform="`translate(${-findHighlightViewport.scrollLeft} ${-findHighlightViewport.scrollTop})`">
                        <rect v-for="(rect, index) in findHighlightRects" :key="index" :x="rect.x" :y="rect.y" :width="rect.width" :height="rect.height" />
                    </g>
                </svg>
            </div>
            <section v-if="isPreviewing" ref="previewSurface" class="markdown-preview py-3" :class="{ 'px-3': !isFullscreen }" aria-label="Markdown Preview" tabindex="0">
                <Markdown v-if="content.trim()" class="content" :content="content" />
                <p v-else>Nothing to preview yet.</p>
            </section>
            <span v-if="tip" class="tip">{{ tip }}</span>
        </div>
    </Teleport>
</template>

<style scoped lang="scss">
div.markdown-editor {
    min-height: 0;

    &.fullscreen {
        position: fixed;
        z-index: 10000;
        box-sizing: border-box;
        overflow: hidden;
        background-color: var(--light-1);
        padding-top: env(safe-area-inset-top);
        padding-right: env(safe-area-inset-right);
        padding-bottom: env(safe-area-inset-bottom);
        padding-left: env(safe-area-inset-left);
    }

    header.toolbar {
        overflow-x: auto;
        width: stretch;
        box-sizing: border-box;
        background-color: var(--light-2);
        border-radius: 0.25rem 0.25rem 0 0;
    }

    &.fullscreen header.toolbar {
        flex: 0 0 auto;
        border-radius: 0;
    }

    .markdown-preview, textarea {
        box-sizing: border-box;
    }

    .find-panel {
        position: sticky;
        inset-block-start: 0;
        z-index: 1;
        flex: 0 0 auto;
        border-block-end: 1px solid var(--light-3);

        input {
            min-width: 0;
            flex-basis: 10rem;
        }
    }

    button.tool {
        display: grid;
        place-items: center;
        flex: 0 0 1.5rem;
        width: 1.5rem;
        height: 1.5rem;

        i {
            font-size: 0.8rem;
        }

        span {
            font-size: 0.75rem;
            font-weight: var(--fw-heavy);
            line-height: 1rem;
        }
    }

    textarea {
        border-top-left-radius: 0;
        border-top-right-radius: 0;
    }

    .editor-source {
        position: relative;
    }

    .find-highlight {
        position: absolute;
        overflow: hidden;
        pointer-events: none;
        fill: color-mix(in srgb, var(--secondary) 35%, transparent);

        @media (forced-colors: active) {
            forced-color-adjust: none;
            fill: none;
            stroke: Highlight;
        }
    }

    textarea:focus + .find-highlight {
        visibility: hidden;
    }

    &.fullscreen :is(.editor-source, textarea, .markdown-preview) {
        flex: 1 1 auto;
        inline-size: 100%;
        min-height: 0;
    }

    &.fullscreen :is(textarea, .markdown-preview) {
        overflow: auto;
        overflow-wrap: anywhere;
        padding-inline: max(1rem, (100% - var(--content-width)) / 2);
        scrollbar-gutter: stable both-edges;
    }

    &.fullscreen textarea {
        resize: none;
        border-inline-width: 0;
        text-align: left;
        white-space: pre-wrap;

        &:hover, &:focus, &:focus-visible {
            border-color: transparent;
            outline: none;
        }
    }

    &.fullscreen .find-panel {
        max-height: 50%;
        overflow-y: auto;
    }
}

div.markdown-editor.bounded {
    flex: 1 1 auto;
    min-height: 0;

    label, header.toolbar {
        flex: 0 0 auto;
    }

    .editor-source, textarea {
        flex: 1 1 auto;
        min-height: 0;
    }

    textarea {
        overflow-y: auto;
        resize: none;
    }
}
</style>