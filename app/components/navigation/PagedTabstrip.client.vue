<script setup lang="ts">
defineProps<{
    tabs: TabItem[]
    hideTabs?: boolean
}>()

const route = useRoute()
</script>

<template>
    <article class="column inline tabbed-shell">
        <nav v-if="!hideTabs" v-adaptive class="row tabstrip wide">
            <TransitionGroup name="tabs">
                <template v-for="tab in tabs" :key="tab.route">
                    <NuxtLink v-if="!tab.hide?.()"
                        :class="{ selected: tab.route == route.fullPath }"
                        :to="tab.route"
                        :title="tab.label"
                        :aria-label="tab.label"
                    >
                        <i :class="`fa-solid ${tab.icon}`"></i>
                        <span>{{ tab.label }}</span>
                    </NuxtLink>
                </template>
            </TransitionGroup>
        </nav>
        <slot />
    </article>
</template>