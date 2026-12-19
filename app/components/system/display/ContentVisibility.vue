<script setup lang="ts">
import type { TagAction } from "@@/shared/types"
import { rules } from "@@/shared/utils/Validator"

const props = defineProps<{
    tags: string[]
    direct?: boolean
}>()

defineOptions({ inheritAttrs: false })

const settings = useSettings()
const userSettings = useUserSettings()

function appVisibilityMode(tag: string) {
    if (rules.content.tag.accepts(tag)) return settings.app.content.visibility[tag]
}

function userVisibilityMode(tag: string) {
    if (rules.content.tag.accepts(tag)) return userSettings.preferences.content.visibility[tag]
}

const revealed = ref(false)
const mode = computed(() => {
    let visibility: TagAction = "show"

    for (const tag of props.tags) {
        const tagMode = userVisibilityMode(tag) ?? appVisibilityMode(tag)
        if (tagMode === "filter") return "filter"
        if (tagMode === "mask") visibility = "mask"
    }

    return visibility
})

watch(mode, () => {
    revealed.value = false
})

const labels = [
    { tag: "nsfw", label: "NSFW" },
    { tag: "spoiler", label: "Spoiler" }
]

const tagLabels = computed(() => {
    return props.tags.map(t => labels.find(l => l.tag === t)?.label).join(", ")
})

</script>

<template>
    <template v-if="mode !== 'filter' || direct">
        <template v-if="mode !== 'show' && !revealed">
            <section class="box column g-2" v-bind="$attrs" @click.stop>
                <button type="button" class="small warning" @click.stop="revealed = true">
                    Reveal ({{ tagLabels }})
                </button>
            </section>
        </template>
        <template v-else>
            <slot />
        </template>
    </template>
</template>
