<script setup lang="ts">
const props = defineProps<{
    currentTab: string
    tabs: {
        label: string
        icon?: string
    }[]
}>()

const emit = defineEmits<{
    (event: 'switchTabs', tab: string): void
}>()

</script>

<template>
    <div class="slotted-tabstrip column inline">
        <nav class="row tabstrip">
            <TransitionGroup name="tabs">
                <button v-for="tab in tabs"
                    :class="{ selected: tab.label == currentTab }"
                    @click="emit('switchTabs', tab.label)"
                    :key="tab.label"
                >
                    <i v-if="tab.icon" :class="tab.icon"></i>
                    <span>{{ tab.label }}</span>
                </button>
            </TransitionGroup>
        </nav>
        <template v-for="(_, slot) in $slots" :name="slot">
            <slot :name="slot" v-if="currentTab == slot" />
        </template>
    </div>
</template>

<style scoped lang="scss">
.slotted-tabstrip {
    width: 100%;
}
</style>