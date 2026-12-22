<script setup lang="ts" generic="T extends { id: string }">
import type { FeedDatasource } from "@@/app/utils/data"
import { rules } from "@@/shared/utils/Validator"

const props = defineProps<{
    items: FeedDatasource<T>
}>()

const settings = useSettings()
const userSettings = useUserSettings()

const sortType = props.items.sortBy

function isStringArray(value: unknown): value is string[] {
    return Array.isArray(value) && value.every(tag => typeof tag === "string")
}

function contentTags(item: T): readonly string[] {
    if ("tags" in item && isStringArray(item.tags)) return item.tags
    if ("context" in item && item.context && typeof item.context === "object" && "tags" in item.context && isStringArray(item.context.tags)) {
        return item.context.tags
    }
    return []
}

function appVisibilityMode(tag: string) {
    if (rules.content.tag.accepts(tag)) return settings.app.content.visibility[tag]
}

function userVisibilityMode(tag: string) {
    if (rules.content.tag.accepts(tag)) return userSettings.preferences.content.visibility[tag]
}

const visibleItems = computed(() => (props.items.data.value ?? []).filter(item =>
    !contentTags(item).some(tag => (userVisibilityMode(tag) ?? appVisibilityMode(tag) ?? "show") === "filter"),
))
const showLoading = computed(() => !visibleItems.value.length && ["idle", "pending"].includes(props.items.status.value))
const showError = computed(() => !visibleItems.value.length && props.items.status.value === "error")
const showEmpty = computed(() => !visibleItems.value.length && props.items.status.value === "success")

const spinRefresh = ref(false)
watch(() => props.items.status.value, (status) => {
    if (status == "pending") {
        spinRefresh.value = true
    }
    else {
        setTimeout(() => spinRefresh.value = false, 512)
    }
})
</script>

<template>
    <div class="column g-2">
        <header v-if="items.sorting" v-adaptive:sm class="sorting row wrap center g-2">
            <button class="refresh primary" aria-label="Refresh Feed" :aria-busy="items.pending.value" @click="items.refresh()">
                <i class="fa-solid fa-rotate" :class="{ spin: spinRefresh }"></i>
            </button>
            <ClientOnly>
                <slot name="buttons" />
                <div class="row fill f-1 g-2">
                    <button class="sort-option secondary f-1 b-0" :class="{ selected: sortType === 'new' }" title="New" aria-label="New" @click="items.setSort('new')">
                        <i class="fa-solid fa-egg" aria-hidden="true"></i>
                        <span>New</span>
                    </button>
                    <button class="sort-option secondary f-1 b-0" :class="{ selected: sortType === 'hot' }" title="Hot" aria-label="Hot" @click="items.setSort('hot')">
                        <i class="fa-solid fa-fire" aria-hidden="true"></i>
                        <span>Hot</span>
                    </button>
                    <button class="sort-option secondary f-1 b-0" :class="{ selected: sortType === 'top' }" title="Top" aria-label="Top" @click="items.setSort('top')">
                        <i class="fa-solid fa-ranking-star" aria-hidden="true"></i>
                        <span>Top</span>
                    </button>
                </div>
            </ClientOnly>
        </header>
        <ClientOnly>
            <div v-if="visibleItems.length && $slots.items" class="column g-4">
                <slot name="items" :items="visibleItems" />
            </div>
            <TransitionGroup v-else name="feed" tag="ul" class="feed-items column g-2">
                <li v-for="item in visibleItems" :key="item.id">
                    <slot name="item" v-bind="(item as T)" />
                </li>
                <li v-if="showLoading" key="loading" class="box empty-state stacked" role="status">
                    <i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>
                    <span>Loading feed...</span>
                </li>
                <li v-else-if="showError" key="error" class="box empty-state stacked" role="alert">
                    <span>Unable to load this feed.</span>
                    <button class="link" @click="items.refresh()">Retry</button>
                </li>
                <li v-else-if="showEmpty" key="empty" class="box empty-state stacked">
                    {{ props.items.data.value?.length ? "No content matches your visibility preferences." : "There is nothing here currently." }}
                </li>
            </TransitionGroup>
        </ClientOnly>
        <button v-if="items.more.value" class="link" :disabled="items.loading.value || items.pending.value" @click="items.loadMore()">
            <i class="fa-solid fa-angles-down"></i>
            {{ items.loading.value ? "Loading..." : "Load More" }}
        </button>
    </div>
</template>

<style scoped lang="scss">

.sorting.compact > .sort-option > span {
    display: none;
}

.feed-items {
    position: relative;
}

.feed-items > li {
    width: 100%;
}

.feed-items > li > :deep(*) {
    width: 100%;
}

.feed-move {
    transition: transform var(--motion-duration-fast) var(--motion-easing-standard);
}

.feed-enter-active,
.feed-leave-active {
    transition: opacity var(--motion-duration-fast) var(--motion-easing-standard), transform var(--motion-duration-fast) var(--motion-easing-standard);
}

.feed-enter-from,
.feed-leave-to {
    opacity: 0;
    transform: translateY(0.25rem);
}

.feed-leave-active {
    position: absolute;
    right: 0;
    left: 0;
}
</style>