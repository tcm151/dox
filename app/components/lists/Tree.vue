<script setup lang="ts">
const props = defineProps<{
    items: any[]
    children: any[]
    getChildren: Function
}>()

defineSlots<{
    item(props: { item: any }): any
}>()

const hiddenChildren = ref<string[]>([])
function toggleChildren(id: string) {
    if (hiddenChildren.value.includes(id)) {
        hiddenChildren.value = hiddenChildren.value.filter(c => c != id)
    }
    else {
        hiddenChildren.value.push(id)
    }
}
</script>

<template>
    <ul>
        <CollapseTransition group :speed="200">
            <li v-for="item in children" :key="item.id" class="comment-tree-item row" :class="{ 'collapsed': hiddenChildren.includes(item.id) }">
                <button
                    v-if="getChildren(item, items).length"
                    type="button"
                    class="indent-line br-small mb-1 mr-4"
                    :aria-label="hiddenChildren.includes(item.id) ? 'Expand replies' : 'Collapse replies'"
                    :aria-expanded="!hiddenChildren.includes(item.id)"
                    @click="toggleChildren(item.id)"
                />
                <div v-else class="indent-line br-small mb-1 mr-4" aria-hidden="true" />
                <div class="f-1">
                    <slot name="item" :item="item" />
                    <CollapseTransition>
                        <Tree v-if="!hiddenChildren.includes(item.id)" class="ml-2" :items="items" :children="getChildren(item, items)" :get-children="getChildren">
                            <template #item="slotProps">
                                <slot name="item" v-bind="slotProps" />
                            </template>
                        </Tree>
                    </CollapseTransition>
                </div>
            </li>
        </CollapseTransition>
    </ul>
</template>

<style scoped lang="scss">
.indent-line {
    background-color: var(--secondary-1);
    flex: 0 0 8px;
}

button.indent-line {
    appearance: none;
    border: 0;
    padding: 0;
    cursor: pointer;
}

.indent-line:hover {
    background-color: var(--secondary-2);
}

.comment-tree-item.collapsed .indent-line {
    background-color: var(--secondary-2);
}

</style>