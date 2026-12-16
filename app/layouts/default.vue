<script setup lang="ts">
import SiteFooter from "~/components/navigation/SiteFooter.vue"

const route = useRoute()
const isFeedRoute = computed(() => route.path === "/feed" || route.path.startsWith("/feed/"))
</script>

<template>
    <main class="page column inline">
        <slot />
        <SiteFooter v-if="!isFeedRoute" />
    </main>
</template>

<style scoped lang="scss">
main.page {
    overflow-anchor: none;
}
</style>