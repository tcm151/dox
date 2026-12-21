export default defineNuxtRouteMiddleware(async (to) => {
    if (!/^\/feeds?(?:\/|$)/.test(to.path)) return

    const path = to.path.replace(/\/$/, "")
    const savedFeed = path === "/feeds" || path.startsWith("/feeds/")
    const feedSetting = savedFeed ? "saved" : feedSettingsByRoute[path]

    const settings = useSettings()
    await callOnce("app.settings", () => settings.refresh())
    const publicationFeedDisabled = settings.app.publications.enabled && !settings.showPublicationFeed
    if (publicationFeedDisabled || (feedSetting && !settings.app.feeds[feedSetting])) {
        return abortNavigation(createError({ statusCode: 404, statusMessage: "Feed is not available." }))
    }
})
