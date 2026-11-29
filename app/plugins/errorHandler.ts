export default defineNuxtPlugin((nuxtApp) => {
    const hints = useHints()
    
    nuxtApp.vueApp.config.errorHandler = (error, context) => {
        hints.addHttpError(error, "An unexpected error occurred.")
    }
})