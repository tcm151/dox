<script setup lang="ts">
const props = defineProps<{
    code?: string
    language?: string
}>()

const markdown = computed(() => {
    return [
        `\`\`\`${props.language ?? ""}`,
        `${props.code}`,
        `\`\`\``,
    ].join("\n")
})
</script>

<template>
    <div class="codeblock br-small p-4" v-html="renderMarkdown(markdown)"></div>
</template>

<style scoped lang="scss">
    div.codeblock {
        background-color: var(--secondary-1);
        overflow-x: auto;
        overflow-y: hidden;

        :deep(pre) {
            overflow: visible;
        }
    }
    
    div.codeblock:not(.wrap) {
        overflow-x: auto;
    }

    div.codeblock.error {
        color: var(--danger-dark);
        background-color: var(--danger-light);
        
        :deep(code) {
            color: var(--danger-dark);
            background-color: var(--danger-light);
        }
    }
</style>