<script setup lang="ts">
import type { Topic, User } from '@@/shared/types'
import type { SearchResult } from '@@/shared/types/previews'
import { rules } from "@@/shared/utils/Validator"

const route = useRoute()
const router = useRouter()

function queryValue(value: unknown) {
    return typeof value === "string" ? value : ""
}

const filters = reactive({
    text: queryValue(route.query.text),
    type: queryValue(route.query.type),
    topic: queryValue(route.query.topic),
    user: queryValue(route.query.user),
    from: queryValue(route.query.from),
    to: queryValue(route.query.to),
})
const topicQuery = ref(filters.topic)
const advancedFiltersExpanded = ref(false)

const topics = useDatasource<Pick<Topic, "id" | "score">[]>("/api/topic/available")
const users = useDatasource<User[]>("/api/user")

const topicOptions = computed(() => {
    const options = (topics.data.value ?? []).flatMap((topic) => {
        const value = extractId(topic.id)
        return value ? [value] : []
    })
    const query = topicQuery.value.toLowerCase()
    if (!query || query === filters.topic.toLowerCase()) return options

    return options.filter(option => option.toLowerCase().includes(query))
})

const authorOptions = computed(() => {
    const query = filters.user.toLowerCase()
    if (!query) return []

    return (users.data.value ?? [])
        .filter(user => user.name.toLowerCase().includes(query))
        .map(user => user.name)
})
const searchQuery = computed(() => ({
    text: queryValue(route.query.text),
    type: queryValue(route.query.type) || undefined,
    topic: queryValue(route.query.topic) || undefined,
    user: queryValue(route.query.user) || undefined,
    from: queryValue(route.query.from) || undefined,
    to: queryValue(route.query.to) || undefined,
}))
const feed = useFeedDatasource<SearchResult>("/api/feed/search", {
    query: searchQuery,
})
const loading = computed(() => feed.status.value.toString() == "pending")
let formChangeTimeout: ReturnType<typeof setTimeout> | undefined

watch(() => route.fullPath, () => {
    const topic = queryValue(route.query.topic)
    Object.assign(filters, {
        text: queryValue(route.query.text),
        type: queryValue(route.query.type),
        topic,
        user: queryValue(route.query.user),
        from: queryValue(route.query.from),
        to: queryValue(route.query.to),
    })
    topicQuery.value = topic
})

function updateTopicQuery(value: string) {
    topicQuery.value = value
    if (value !== filters.topic) {
        filters.topic = ""
    }
}

async function selectTopic(value: string) {
    topicQuery.value = value
    filters.topic = value
    await search()
}

async function selectAuthor(value: string) {
    filters.user = value
    await search()
}

function cancelScheduledSearch() {
    if (!formChangeTimeout) return
    clearTimeout(formChangeTimeout)
    formChangeTimeout = undefined
}

async function clearAdvancedFilters() {
    Object.assign(filters, {
        type: "",
        topic: "",
        user: "",
        from: "",
        to: "",
    })
    topicQuery.value = ""
    await search()
}

function scheduleSearch() {
    cancelScheduledSearch()
    formChangeTimeout = setTimeout(() => {
        formChangeTimeout = undefined
        search()
    }, 100)
}

async function search() {
    cancelScheduledSearch()

    const query = Object.fromEntries(
        Object.entries(filters).filter(([, value]) => value !== ""),
    )
    const location = { path: route.path, query }

    if (router.resolve(location).fullPath === route.fullPath) {
        await feed.refresh()
        return
    }

    await router.push(location)
}

onBeforeUnmount(() => {
    cancelScheduledSearch()
})
</script>

<template>
    <div class="content-width feed column g-2 p-4">
        <form class="box column g-2 p-2" @submit.prevent="search" @change="scheduleSearch" @input="cancelScheduledSearch">
            <div class="field row g-2">
                <ButtonSpinner id="search" type="submit" class="secondary" :loading="loading" aria-label="Search">
                    <i class="fa-solid fa-magnifying-glass" />
                </ButtonSpinner>
                <input class="f-1" type="search" placeholder="Search..." aria-label="Filter Text" v-model="filters.text">
                <button type="button" class="secondary" aria-label="Clear Filters" @click="clearAdvancedFilters">
                    <i class="fa-solid fa-ban" />
                </button>
                <button type="button" class="secondary" aria-label="Advanced Filters" :aria-expanded="advancedFiltersExpanded" @click="advancedFiltersExpanded = !advancedFiltersExpanded" @keyup.enter.stop>
                    <i :class="advancedFiltersExpanded ? 'fa-solid fa-angles-up' : 'fa-solid fa-angles-down'" aria-hidden="true" />
                </button>
            </div>
            <CollapseTransition :speed="400">
                <div v-show="advancedFiltersExpanded" class="column g-2">
                    <div class="filters row wrap inline g-2">
                        <div class="field f-1 b-0">
                            <!-- <label for="search-type">Type</label> -->
                            <select id="search-type" class="px-2 py-1" aria-label="Type" v-model="filters.type">
                                <option value="">All Content</option>
                                <option value="post">Posts</option>
                                <option value="thread">Threads</option>
                                <option value="gallery">Galleries</option>
                                <option value="link">Links</option>
                                <option value="comment">Comments</option>
                            </select>
                        </div>
                        <div class="field f-1 b-0">
                            <!-- <label for="search-topic">Topic</label> -->
                            <Autocomplete
                                id="search-topic"
                                class="py-1"
                                aria-label="Topic"
                                mode="search"
                                placeholder="All Topics"
                                :options="topicOptions"
                                :model-value="topicQuery"
                                :loading="topics.status.value === 'pending'"
                                :wide="true"
                                @update:model-value="updateTopicQuery"
                                @select="selectTopic"
                                @enter="search"
                            />
                        </div>
                        <div class="field f-1 b-0">
                            <!-- <label for="search-user">Author</label> -->
                            <Autocomplete
                                id="search-user"
                                class="py-1"
                                aria-label="Author"
                                mode="search"
                                v-bind="rules.feed.searchUser.html"
                                placeholder="Username"
                                spellcheck="false"
                                :options="authorOptions"
                                :loading="users.status.value === 'pending'"
                                :wide="true"
                                v-model="filters.user"
                                @enter="search"
                                @select="selectAuthor"
                            />
                        </div>
                        <div class="row wrap f-1 g-2">
                            <div class="field f-1 b-0">
                                <label for="search-from">From</label>
                                <input id="search-from" class="px-2 py-1" type="date" v-model="filters.from">
                            </div>
                            <div class="field f-1 b-0">
                                <label for="search-to">To</label>
                                <input id="search-to" class="px-2 py-1" type="date" v-model="filters.to">
                            </div>
                        </div>
                    </div>
                </div>
            </CollapseTransition>
        </form>
        <Feed :items="feed">
            <template #item="item">
                <MultiPreview :item="item" />
            </template>
        </Feed>
    </div>
</template>

<style scoped lang="scss">
.field {
    label {
        margin-bottom: 0.25rem;
    }
}
</style>