import { getSafeReturnPath, isPublicAccessPage } from "@@/shared/utils/returnTo"

export default defineNuxtRouteMiddleware(async (to) => {
    const settings = useSettings()
    await callOnce("app.settings", () => settings.refresh())
    if (
        !settings.app.admin.access.private
        || isPublicAccessPage(to.path, typeof to.query.confirmation === "string")
    ) {
        return
    }

    const session = getSession()
    if (session.isAuthenticated) return

    const returnTo = getSafeReturnPath(to.fullPath)
    return navigateTo(`/access?returnTo=${encodeURIComponent(returnTo)}`)
})
