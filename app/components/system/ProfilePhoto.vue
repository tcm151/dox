<script setup lang="ts">
const props = defineProps<{
    photo?: string
}>()

const source = computed(() => {
    const id = extractId(props.photo)
    return id ? `/cdn/image/${id}` : "https://bulma.io/assets/images/placeholders/64x64.png"
})
</script>

<template>
    <figure class="image is-64x64">
        <img :src="source" class="br-small" alt="" width="64" height="64">
    </figure>
</template>

<style scoped lang="scss">
img {
    height: 100%;
    object-fit: contain;
    outline: 1px solid var(--light-2);
}
</style>
