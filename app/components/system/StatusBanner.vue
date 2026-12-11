<script setup lang="ts">
const props = defineProps<{
    status: {
        message: string
        color: string
        role: string
    }
}>()
</script>

<template>
    <p class="box text center" :class="props.status.color" :role="props.status.role">
        {{ props.status.message }}
    </p>
</template>
