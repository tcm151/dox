<script setup lang="ts">
const props = defineProps<{
    photo?: string
}>()

const image = ref<HTMLImageElement>()
const photoFailed = ref(false)
watch(() => props.photo, () => { photoFailed.value = false })

const source = computed(() => {
    const id = extractId(props.photo)
    if (id && !photoFailed.value) return `/cdn/image/${id}`
})

onMounted(() => {
    if (image.value?.complete && image.value.naturalWidth === 0) photoFailed.value = true
})
</script>

<template>
    <figure class="image is-64x64">
        <img v-if="source" ref="image" :src="source" class="br-small" alt="" width="64" height="64" @error="photoFailed = true">
        <svg v-else class="profile-photo-placeholder br-small" width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="24" r="7" fill="currentColor" />
            <path d="M18 45a14 12 0 0 1 28 0v2H18z" fill="currentColor" />
        </svg>
    </figure>
</template>

<style scoped lang="scss">
img {
    height: 100%;
    object-fit: contain;
}

img, .profile-photo-placeholder {
    outline: 1px solid var(--light-2);
}

.profile-photo-placeholder {
    background-color: var(--light-2);
    color: var(--dark-3);
}
</style>
