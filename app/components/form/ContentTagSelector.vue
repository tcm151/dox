<script setup lang="ts">
import type { ContentTag } from "@@/shared/types"
import { rules } from "@@/shared/utils/Validator"

const tags = defineModel<string[]>({ default: () => [] })

const labels: Record<ContentTag, string> = {
    nsfw: "NSFW",
    spoiler: "Spoiler",
}

function toggle(tag: ContentTag) {
    tags.value = tags.value.includes(tag)
        ? tags.value.filter(value => value !== tag)
        : [...tags.value, tag]
}
</script>

<template>
    <ul class="row g-2">
        <li v-for="tag in rules.content.tag.values" :key="tag">
            <button type="button" class="tag" :class="{ danger: tags.includes(tag) }" @click="toggle(tag)">
                {{ labels[tag] }}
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
