const focusableSelector = 'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'

export function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
    if (!container) return []

    return Array.from(container.querySelectorAll<HTMLElement>(focusableSelector))
        .filter(element => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden")
}

export function trapTabFocus(container: HTMLElement | null, event: KeyboardEvent): void {
    if (event.key !== "Tab" || !container) return

    const focusable = getFocusableElements(container)
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (!first || !last) {
        event.preventDefault()
        container.focus()
        return
    }

    if (event.shiftKey && (document.activeElement === first || document.activeElement === container)) {
        event.preventDefault()
        last.focus()
    }
    else if (!event.shiftKey && (document.activeElement === last || document.activeElement === container)) {
        event.preventDefault()
        first.focus()
    }
}
