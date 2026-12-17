<script setup lang="ts">
definePageMeta({
    middleware: (to) => {
        if (!useSettings().app.feeds.search) {
            return abortNavigation(createError({ status: 404, statusText: "Page Not Found", fatal: true }))
        }

        return navigateTo({ path: "/feed/search", query: to.query, hash: to.hash })
    },
})
</script>
