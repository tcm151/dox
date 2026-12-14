const fallbackPath = "/feed/home"
const localOrigin = "https://classicforum.invalid"

export function isPublicAccessPage(path: string, hasConfirmation: boolean): boolean {
    return [
        "/access",
        "/about",
        "/contact",
        "/register",
        "/profile/confirm",
        "/profile/reset-password",
        "/unavailable",
    ].includes(path) || (path === "/profile" && hasConfirmation)
}

export function getSafeReturnPath(value: unknown): string {
    if (
        typeof value !== "string"
        || !value.startsWith("/")
        || value.startsWith("//")
        || value.includes("\\")
        || /[\u0000-\u001f]/.test(value)
    ) {
        return fallbackPath
    }

    try {
        const url = new URL(value, localOrigin)
        if (url.origin !== localOrigin) return fallbackPath
        return `${url.pathname}${url.search}${url.hash}`
    }
    catch {
        return fallbackPath
    }
}
