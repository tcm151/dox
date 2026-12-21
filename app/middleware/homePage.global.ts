export default defineNuxtRouteMiddleware(async (to) => {
    if (to.path !== "/") return

    const settings = useSettings()
    await callOnce("app.settings", () => settings.refresh())
    if (!settings.showPublicationHome) return navigateTo("/feed")
})
