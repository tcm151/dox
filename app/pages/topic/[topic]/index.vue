<script setup lang="ts">
import type { Pin, Topic, Sortable } from '@@/shared/types'

const route = useRoute()

const id = route.params.topic?.toString()
await useDatasource(`/api/topic/${id}/visit`)

const related = await useDatasource<{ id: string, count: number }[]>(`/api/topic/${id}/related-topics`)
const { data: topic, refresh } = await useDatasource<Topic>(`/api/topic/${id}`, {
    key: `topic:${id}`,
})

const pins = useDatasource<Pin[]>(`/api/topic/${id}/pins`)
const showPins = ref(true)
const showSidebar = ref(true)
const isNarrowScreen = useMediaQuery("(max-width: 600px)")

const feed = useFeedDatasource<Sortable>(`/api/topic/${id}/feed`, {
    sorting: true,
})
</script>

<template>
    <article class="topic-page p-4">
        <template v-if="topic">
            <div class="topic-layout g-2">
                <TopicPreview class="topic-preview" :topic="topic" @refresh="refresh()" />
                <button type="button" class="topic-sidebar-toggle row inline between small secondary" :aria-expanded="showSidebar" aria-controls="topic-sidebar" @click="showSidebar = !showSidebar">
                    <span>{{ showSidebar ? "Collapse Sidebar" : "Expand Sidebar" }}</span>
                    <i class="fa-solid" :class="showSidebar ? 'fa-angles-up' : 'fa-angles-down'" aria-hidden="true"></i>
                </button>
                <CollapseTransition>
                    <TopicDetails
                        id="topic-sidebar"
                        v-show="showSidebar || !isNarrowScreen"
                        class="topic-sidebar"
                        :topic="topic"
                        :related-topics="related.data.value"
                    />
                </CollapseTransition>
                <section class="topic-feed column g-2">
                    <section v-if="pins.data.value?.length" class="column g-2">
                        <header class="row inline between">
                            <h2>Featured</h2>
                            <button type="button" class="small secondary" :aria-label="showPins ? 'Collapse featured pins' : 'Expand featured pins'" :aria-expanded="showPins" aria-controls="topic-pins-list" @click="showPins = !showPins">
                                <i class="fa-solid" :class="showPins ? 'fa-angles-up' : 'fa-angles-down'" aria-hidden="true"></i>
                                <!-- <span>{{ showPins ? "Collapse" : "Expand" }}</span> -->
                            </button>
                        </header>
                        <CollapseTransition>
                            <ul id="topic-pins-list" v-show="showPins" class="column g-2">
                                <li v-for="pin in pins.data.value" :key="pin.id">
                                    <MultiPreview :item="pin.item" pinned />
                                </li>
                            </ul>
                        </CollapseTransition>
                    </section>
                    <Feed :items="feed">
                        <template #item="item">
                            <MultiPreview :item="item" />
                        </template>
                    </Feed>
                </section>
            </div>
        </template>
        <section v-else class="box empty-state">
            <p>This topic hasn't been used yet.</p>
        </section>
    </article>
</template>

<style scoped lang="scss">
.topic-page {
    @include fit-width(75rem, 1rem);

    .topic-layout {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 18rem;
        grid-template-areas:
            "preview sidebar"
            "feed sidebar";
        align-items: start;
    }

    .topic-preview {
        grid-area: preview;
        min-width: 0;
    }

    .topic-sidebar {
        grid-area: sidebar;
    }

    .topic-sidebar-toggle {
        display: none;
        grid-area: sidebar-toggle;
        width: 100%;
    }

    .topic-feed {
        grid-area: feed;
        min-width: 0;
    }

    @media (max-width: $bp-tablet) {
        .topic-layout {
            grid-template-columns: minmax(0, 1fr);
            grid-template-areas:
                "preview"
                "sidebar-toggle"
                "sidebar"
                "feed";
        }

        .topic-sidebar-toggle {
            display: flex;
        }

    }
}
</style>