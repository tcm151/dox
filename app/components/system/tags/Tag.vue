<script setup lang="ts">
const props = defineProps<{
    to?: string
    hidden?: boolean
    width?: string
    type?: string
    icon?: string
    label?: string | number
    ariaLabel?: string
}>()
</script>

<template>
    <NuxtLink v-if="to && !hidden" class="tag" :class="type" :style="{ width }" :to="to" :aria-label="ariaLabel">
        <i v-if="icon" class="fa-solid" :class="icon"></i>
        <span v-if="label !== undefined && label !== ''">{{ label }}</span>
        <slot />
    </NuxtLink>
    <div v-else-if="!hidden" class="tag" :class="type" :style="{ width }">
        <i v-if="icon" class="fa-solid" :class="icon"></i>
        <span v-if="label !== undefined && label !== ''">{{ label }}</span>
        <slot />
    </div>
</template>

<style scoped lang="scss">
.tag.default {
    color: var(--dark-0);
    background-color: var(--secondary-2);
    transition:
        color var(--motion-duration-quick) var(--motion-easing-standard),
        background-color var(--motion-duration-quick) var(--motion-easing-standard);
}

.tag.default:hover {
    color: var(--light-base);
    background-color: var(--secondary-3);
}

.tag.inline {
    display: inline-block;
}

.tag.fw-normal {
    font-weight: var(--fw-normal);
}
.tag.fw-thick {
    font-weight: var(--fw-thick);
}
.tag.fw-heavy {
    font-weight: var(--fw-heavy);
}
</style>