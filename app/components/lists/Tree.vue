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
    <div>
        <CollapseTransition group :speed="200">
            <div v-for="item in children" :key="item.id" class="outside row" :class="{ 'collapsed': hiddenChildren.includes(item.id) }">
                <aside class="indent-line clickable br-small mb-1 mr-4" @click="toggleChildren(item.id)" />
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
            </div>
        </CollapseTransition>
    </div>
</template>

<style scoped lang="scss">
.indent-line {
    background-color: $white-1;
    flex: 0 0 8px;
}

.indent-line:hover {
    background-color: $white-2;
}

.outside.collapsed .indent-line {
    background-color: $white-2;
}

</style>