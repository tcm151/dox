import { getRequestURL, sendRedirect, setResponseHeader } from "h3"
import { authenticateRequest } from "@@/server/utils/auth"
import { cookie } from "@@/server/utils/cookie"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"
import { getSafeReturnPath, isPublicAccessPage } from "@@/shared/utils/returnTo"

const publicApiPaths = new Set([
    "/api/health",
    "/api/profile/login",
    "/api/profile/authenticate",
    "/api/profile/confirm",
    "/api/profile/username-taken",
    "/api/user/register",
    "/api/webhooks/stripe",
])

function isPublicApi(path: string) {
    return publicApiPaths.has(path)
        || /^\/api\/settings\/[^/]+$/.test(path)
        || /^\/api\/profile\/password\/(?:reset|reset\/email|confirm)$/.test(path)
        || /^\/api\/registration\/(?:request|validate)$/.test(path)
}

function isStaticAsset(path: string) {
    return path.startsWith("/_nuxt/")
        || path.startsWith("/images/")
        || /\.(?:avif|css|gif|ico|jpe?g|js|map|png|svg|webmanifest|woff2?|ttf|webp|xml)$/i.test(path)
}

export default defineEventHandler(async (event) => {
    const url = getRequestURL(event)
    const path = url.pathname

    if (path.startsWith("/api/")) {
        if (isPublicApi(path)) return

        const settings = await SettingsManager.get()
        if (settings.admin.access.private) {
            await authenticateRequest(event)
            setResponseHeader(event, "Cache-Control", "private, no-store")
        }
        return
    }

    if (path.startsWith("/cdn/")) {
        const settings = await SettingsManager.get()
        if (!settings.admin.access.private) return

        const session = await cookie.authenticateCookie(event)
        if (!session) await authenticateRequest(event)
        setResponseHeader(event, "Cache-Control", "private, no-store")
        return
    }

    if (isStaticAsset(path)) return

    const session = await cookie.authenticateCookie(event)
    if (session) setResponseHeader(event, "Cache-Control", "private, no-store")

    const settings = await SettingsManager.get()
    if (!settings.admin.access.private || isPublicAccessPage(path, url.searchParams.has("confirmation")) || session) return

    const returnTo = getSafeReturnPath(`${path}${url.search}`)
    return sendRedirect(event, `/access?returnTo=${encodeURIComponent(returnTo)}`, 302)
})
