import type { Ref } from "vue"

type FindMatch = { start: number, end: number }

type FindReplaceOptions = {
    content: Ref<string>
    textarea: Readonly<Ref<HTMLTextAreaElement | null>>
    panel: Readonly<Ref<HTMLElement | null>>
    input: Readonly<Ref<HTMLInputElement | null>>
    fullscreen: Readonly<Ref<boolean>>
    disabled: () => boolean
    maxLength: () => number | undefined
    getScrollContainer: (element: HTMLElement) => HTMLElement | null
}

function findTextMatches(content: string, query: string): FindMatch[] {
    if (!query) return []

    const literal = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const pattern = new RegExp(literal, "giu")
    const matches: FindMatch[] = []
    for (let match = pattern.exec(content); match; match = pattern.exec(content)) {
        matches.push({ start: match.index, end: pattern.lastIndex })
    }
    return matches
}

function replaceTextMatches(content: string, matches: FindMatch[], replacement: string, activeStart: number) {
    let updated = ""
    let end = 0
    let caret = activeStart
    for (const match of matches) {
        updated += content.slice(end, match.start) + replacement
        end = match.end
        if (match.start === activeStart) caret = updated.length
    }
    return { updated: updated + content.slice(end), caret }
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

export function useFindReplace({ content, textarea, panel, input, fullscreen, disabled, maxLength, getScrollContainer }: FindReplaceOptions) {
    const isOpen = ref(false)
    const query = ref("")
    const replacement = ref("")
    const matchOffset = ref(0)
    const replacementTooLong = ref(false)
    const highlightRects = shallowRef<DOMRect[]>([])
    const highlightViewport = shallowRef({ left: 0, top: 0, width: 0, height: 0, scrollLeft: 0, scrollTop: 0 })
    const matches = computed(() => findTextMatches(content.value, query.value))
    const hasMatches = computed(() => matches.value.length > 0)
    const matchIndex = computed(() => {
        const index = matches.value.findIndex(match => match.start >= matchOffset.value)
        return index === -1 ? 0 : index
    })
    const activeMatch = computed(() => matches.value[matchIndex.value])
    const status = computed(() => {
        if (!query.value) return "Enter text to find."
        if (!hasMatches.value) return "No matches."
        const count = matches.value.length
        return `${matchIndex.value + 1} of ${count} ${count === 1 ? "match" : "matches"}`
    })
    const highlight = computed(() => {
        if (!isOpen.value || !highlightRects.value.length) return undefined

        const { left, top, width, height, scrollLeft, scrollTop } = highlightViewport.value
        return {
            rects: highlightRects.value,
            viewport: { width, height, style: { left: `${left}px`, top: `${top}px` } },
            transform: `translate(${-scrollLeft} ${-scrollTop})`,
        }
    })

    watch([query, replacement, content], () => {
        replacementTooLong.value = false
    })
    watch(query, revealActiveMatch, { flush: "post" })
    watch([isOpen, activeMatch, fullscreen], updateHighlight, { flush: "post" })
    watch([isOpen, textarea], ([open, source], _, onCleanup) => {
        if (!open || !source) return

        const observer = new ResizeObserver(updateHighlight)
        observer.observe(source)
        onCleanup(() => observer.disconnect())
    }, { flush: "post" })

    async function open() {
        if (!isOpen.value) matchOffset.value = toContentOffset(content.value, textarea.value?.selectionStart ?? 0)
        replacementTooLong.value = false
        isOpen.value = true
        await nextTick()
        focusInput()
        revealActiveMatch()
    }

    function focusInput() {
        input.value?.focus()
        input.value?.select()
    }

    function close(restoreFocus = true) {
        isOpen.value = false
        if (restoreFocus) textarea.value?.focus({ preventScroll: true })
    }

    function toggle() {
        if (isOpen.value) close()
        else void open()
    }

    function updateHighlight() {
        const source = textarea.value
        const match = activeMatch.value
        highlightRects.value = isOpen.value && source && match
            ? measureFindRange(source, toTextareaOffset(content.value, match.start), toTextareaOffset(content.value, match.end))
            : []
        onScroll()
    }

    function onScroll() {
        const source = textarea.value
        if (!isOpen.value || !source) return

        highlightViewport.value = {
            left: fullscreen.value ? (source.offsetWidth - source.clientWidth) / 2 : source.clientLeft,
            top: source.clientTop,
            width: source.clientWidth,
            height: source.clientHeight,
            scrollLeft: source.scrollLeft,
            scrollTop: source.scrollTop,
        }
    }

    function revealActiveMatch() {
        const match = activeMatch.value
        if (match) revealRange(match.start, match.end)
    }

    function revealRange(start: number, end: number) {
        const source = textarea.value
        if (!source) return

        source.setSelectionRange(toTextareaOffset(content.value, start), toTextareaOffset(content.value, end))
        const [first, ...rest] = measureFindRange(source, source.selectionStart, source.selectionEnd)
        if (!first) return

        const top = first.top
        const height = rest.reduce((bottom, rect) => Math.max(bottom, rect.bottom), first.bottom) - top
        const revealHeight = height <= source.clientHeight ? height : first.height
        if (top < source.scrollTop || top + revealHeight > source.scrollTop + source.clientHeight) {
            source.scrollTop = top - (source.clientHeight - revealHeight) / 2
        }

        if (fullscreen.value) return

        const container = getScrollContainer(source)
        if (!container) return

        const viewport = window.visualViewport
        const viewportTop = viewport?.offsetTop ?? 0
        const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight)
        const scrollport = container === document.scrollingElement ? null : container.getBoundingClientRect()
        const containerTop = scrollport ? scrollport.top + container.clientTop : viewportTop
        const containerBottom = scrollport ? containerTop + container.clientHeight : viewportBottom
        const visibleTop = Math.max(viewportTop, containerTop, panel.value?.getBoundingClientRect().bottom ?? containerTop)
        const visibleBottom = Math.min(viewportBottom, containerBottom)
        const visibleHeight = visibleBottom - visibleTop
        const pageRevealHeight = revealHeight <= visibleHeight ? revealHeight : first.height
        const matchTop = source.getBoundingClientRect().top + source.clientTop + top - source.scrollTop
        const matchBottom = matchTop + pageRevealHeight
        const paddingRoom = Math.max(0, visibleHeight - pageRevealHeight)
        const style = getComputedStyle(source)
        if (matchTop < visibleTop) {
            container.scrollTop += matchTop - visibleTop - Math.min(paddingRoom, Number.parseFloat(style.paddingTop))
        }
        else if (matchBottom > visibleBottom) {
            container.scrollTop += matchBottom - visibleBottom + Math.min(paddingRoom, Number.parseFloat(style.paddingBottom))
        }
    }

    function move(direction: -1 | 1) {
        const count = matches.value.length
        if (!count) return

        const match = matches.value[(matchIndex.value + direction + count) % count]
        if (!match) return
        matchOffset.value = match.start
        revealRange(match.start, match.end)
    }

    async function replace(all = false) {
        const current = activeMatch.value
        if (!current) return

        const { updated, caret } = replaceTextMatches(content.value, all ? matches.value : [current], replacement.value, current.start)
        const limit = maxLength()
        if (limit !== undefined && updated.length > limit) {
            replacementTooLong.value = true
            return
        }

        content.value = updated
        matchOffset.value = caret
        await nextTick()
        const next = all ? undefined : activeMatch.value
        if (!hasMatches.value) focusInput()
        revealRange(next?.start ?? caret, next?.end ?? caret)
    }

    function handleEnter(event: KeyboardEvent) {
        if (event.isComposing || disabled()) return

        event.preventDefault()
        if (event.currentTarget === input.value) {
            move(event.shiftKey ? -1 : 1)
            return
        }
        void replace()
    }

    function handleShortcut(event: KeyboardEvent) {
        if (!disabled() && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
            event.preventDefault()
            void open()
            return true
        }
        if (!isOpen.value) return false

        if (event.key === "Escape") {
            event.preventDefault()
            event.stopPropagation()
            close()
            return true
        }
        if (event.key === "F3") {
            event.preventDefault()
            move(event.shiftKey ? -1 : 1)
            return true
        }
        return false
    }

    return reactive({
        isOpen, query, replacement, hasMatches, status, replacementTooLong, highlight,
        toggle, close, move, replace, onScroll, handleEnter, handleShortcut,
    })
}
