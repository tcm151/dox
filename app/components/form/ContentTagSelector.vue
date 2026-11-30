<script setup lang="ts">
const tags = defineModel<string[]>({ default: () => [] })

const options = [
    { value: 'nsfw', label: 'NSFW' },
    { value: 'spoiler', label: 'Spoiler' },
]

function toggle(tag: string) {
    tags.value = tags.value.includes(tag)
        ? tags.value.filter(value => value !== tag)
        : [...tags.value, tag]
}
</script>

<template>
    <ul class="row g-2">
        <li v-for="tag in options" :key="tag.value">
            <button type="button" class="tag" :class="{ danger: tags.includes(tag.value) }" @click="toggle(tag.value)">
                {{ tag.label }}
            </button>
        </li>
    </ul>
</template>

<style scoped lang="scss">
@media (max-width: $bp-mobile) {
    button.tag {
        padding-inline: 0.25rem;
    }
}
</style>
