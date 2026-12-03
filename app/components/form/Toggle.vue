<script setup lang="ts">

const props = defineProps<{
    enabled: boolean
    name?: string
    label?: string
    ariaLabel?: string
    disabled?: boolean
}>()

const emit = defineEmits<{
    (event: 'update:enabled', enabled: boolean): void
}>()

</script>

<template>
    <div class="row g-2" :class="{ disabled }">
        <label class="toggle p-1">
            <input
                type="checkbox"
                :checked="enabled"
                :name="name"
                :aria-label="ariaLabel ?? label"
                :disabled="disabled"
                @change="emit('update:enabled', ($event.target as HTMLInputElement).checked)"
            />
            <span class="slider" />
        </label>
        <slot name="label" v-if="label">
            <span class="label">{{ label }}</span>
        </slot>
    </div>
</template>

<style scoped lang="scss">

div.row {
    align-items: center;
    margin-block: 2px;
}

label.toggle {
    display: inline-block;
    position: relative;
    width: 1.6rem;
    height: 0.8rem;
    border-radius: 0.75rem;
    background-color: var(--secondary-2);
    cursor: pointer;
    
    input {
        // visually hidden but still focusable and exposed to assistive technology
        margin: 0;
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        opacity: 0;
        cursor: inherit;
    }
    
    span.slider {
        right: 50%;
        position: absolute;
        width: 0.8rem;
        height: 0.8rem;
        border-radius: 0.5rem;
        background-color: var(--secondary-1);
        transition:
            background-color var(--motion-duration-quick) var(--motion-easing-standard),
            transform var(--motion-duration-quick) var(--motion-easing-standard);
    }

    input:checked + span.slider {
        background-color: var(--success-light);
        transform: translateX(100%);
    }

}

label.toggle:has(input:focus-visible) {
    outline: 2px solid var(--link);
}

label.toggle:has(input:checked) {
    background-color: var(--success);
    transition: background-color var(--motion-duration-quick) var(--motion-easing-standard);
}

div.row.disabled {
    label.toggle {
        cursor: not-allowed;
        background-color: var(--secondary-4);
        
    }
    span.slider {
        background-color: var(--secondary-2);
    }
    input:checked + span.slider {
        background-color: var(--secondary-2);
    }
}

span.label {
    font-weight: var(--fw-bold);
}
</style>