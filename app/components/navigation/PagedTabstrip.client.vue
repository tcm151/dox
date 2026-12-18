<script setup lang="ts">
defineProps<{
    tabs: TabItem[]
    hideTabs?: boolean
}>()

const route = useRoute()

function isSelected(tab: TabItem) {
    return !tab.button && (route.path === tab.route || route.path.startsWith(`${tab.route}/`))
}
</script>

<template>
    <div class="tabbed-shell column inline">
        <nav v-if="!hideTabs" v-adaptive class="row tabstrip wide">
            <TransitionGroup name="tabs">
                <template v-for="tab in tabs" :key="tab.route">
                    <NuxtLink v-if="!tab.hide?.()"
                        :class="{ selected: isSelected(tab) }"
                        :to="tab.route"
                        :title="tab.label"
                        :aria-label="tab.label"
                    >
                        <div class="icon-with-count">
                            <i :class="`fa-solid ${tab.icon}`" aria-hidden="true"></i>
                            <Tag v-if="tab.count && tab.count > 0" class="icon-count-badge danger inverted py-0 px-1 br-large" aria-hidden="true">
                                {{ tab.count > 99 ? "99+" : tab.count }}
                            </Tag>
                        </div>
                        <span>{{ tab.label }}</span>
                    </NuxtLink>
                </template>
            </TransitionGroup>
        </nav>
        <slot />
    </div>
</template>