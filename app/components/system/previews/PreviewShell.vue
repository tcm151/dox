<script setup lang="ts">
const props = defineProps<{
    to?: string
    linkLabel?: string
    pinned?: boolean
    loading?: boolean
}>()

function openPreview(event: MouseEvent) {
    if (!props.to || !(event.target instanceof Element)) return

    const interactive = event.target.closest("a, button, input, select, textarea, [role='button'], [role='link'], [tabindex]:not([tabindex='-1']), .clickable")
    if (interactive && interactive !== event.currentTarget) return

    navigateTo(props.to)
}
</script>

<template>
    <article class="preview-shell box background animate hover-shadow" :class="{ clickable: to, pinned }" :aria-busy="loading" @click="openPreview">
        <NuxtLink v-if="to" class="preview-detail-link" :to="to" :aria-label="linkLabel" @click.stop />
        <slot />
    </article>
</template>

<style scoped lang="scss">
.preview-shell {
    position: relative;

    &.pinned :deep(.main) {
        border: 2px solid var(--secondary-2);
    }

    .preview-detail-link {
        position: absolute;
        inset: 0;
        border-radius: inherit;
        pointer-events: none;

        &:focus-visible {
            outline: 2px solid var(--primary);
            outline-offset: 2px;
        }
    }
}
</style>
