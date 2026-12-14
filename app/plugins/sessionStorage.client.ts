export default defineNuxtPlugin({
    enforce: "pre",
    setup() {
        const { public: { version } } = useRuntimeConfig()
        try {
            const storage = window.sessionStorage
            if (storage.getItem("appVersion") !== version) {
                const wasAuthenticated = storage.getItem("authenticated") === "true"
                storage.clear()
                storage.setItem("appVersion", version)
                if (wasAuthenticated) window.localStorage.setItem("authenticated", "true")
            }
        }
        catch (error) {
            console.warn("Unable to reset session storage for the current app version.", error)
        }

        onNuxtReady(() => {
            const session = getSession()
            window.addEventListener("storage", event => { void session.syncAcrossTabs(event) })
            void session.syncInitialSession()
        })
    },
})
