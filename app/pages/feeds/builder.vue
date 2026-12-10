<script setup lang="ts">
import type { ContentType, Feed, FeedMatchMode, VisibilityMode, SortType, Topic, User } from "@@/shared/types"
import type { SavedFeedInput } from "@@/shared/types/requests"

definePageMeta({ layout: "simple" })

const hints = useHints()
const route = useRoute()

const users = await useDatasource<User[]>("/api/user")
const topics = await useDatasource<Pick<Topic, "id" | "score">[]>("/api/topic/available")

const feedId = computed(() => typeof route.query.id === "string" && route.query.id ? route.query.id : undefined)

const nameInputId = useId()
const userInputId = useId()
const topicInputId = useId()
const contentTypesLabelId = useId()
const modeInputId = useId()
const sortInputId = useId()
const visibilityInputId = useId()
const feedName = ref("")
const feedDescription = ref("")
const userQuery = ref("")
const topicQuery = ref("")
const selectedUsers = ref<User[]>([])
const selectedTopics = ref<string[]>([])
const selectedTypes = ref<ContentType[]>([])
const mode = ref<FeedMatchMode>("any")
const sort = ref<SortType>("hot")
const visibility = ref<VisibilityMode>("private")
const saving = ref(false)
const loadingFeed = ref(Boolean(feedId.value))
const loadedFeedId = ref<string>()
const loadError = ref<string>()

const contentTypeOptions: { value: ContentType, label: string }[] = [
    { value: "post", label: "Posts" },
    { value: "link", label: "Links" },
    { value: "thread", label: "Threads" },
    { value: "gallery", label: "Galleries" },
]

const userOptions = computed(() => {
    const query = userQuery.value.trim().toLowerCase()
    if (!query) return []

    const selected = new Set(selectedUsers.value.map(user => user.id))
    return (users.data.value ?? [])
        .filter(user => !selected.has(user.id) && user.name.toLowerCase().includes(query))
        .map(user => ({ label: user.name, value: user.id }))
})

const topicOptions = computed(() => {
    const query = topicQuery.value.trim().toLowerCase()
    if (!query) return []

    const selected = new Set(selectedTopics.value)
    return (topics.data.value ?? [])
        .flatMap((topic) => {
            const name = extractId(topic.id)
            return name && !selected.has(topic.id) && name.toLowerCase().includes(query)
                ? [{ label: name, value: topic.id }]
                : []
        })
})

function addUser(userId: string) {
    const user = users.data.value?.find(user => user.id === userId)
    if (!user) {
        hints.addError("Unable to add that user. Please search again.")
        userQuery.value = ""
        return
    }

    if (!selectedUsers.value.some(selected => selected.id === user.id)) {
        selectedUsers.value.push(user)
    }
    userQuery.value = ""
}

function addUserFromQuery() {
    const query = userQuery.value.trim().toLowerCase()
    const match = userOptions.value.find(option => option.label.toLowerCase() === query)
    if (match) addUser(match.value)
}

function removeUser(userId: string) {
    selectedUsers.value = selectedUsers.value.filter(user => user.id !== userId)
}

function addTopic(topicId: string) {
    const topic = topics.data.value?.find(topic => topic.id === topicId)
    if (!topic) {
        hints.addError("Unable to add that topic. Please search again.")
        topicQuery.value = ""
        return
    }

    if (!selectedTopics.value.includes(topic.id)) {
        selectedTopics.value.push(topic.id)
    }
    topicQuery.value = ""
}

function addTopicFromQuery() {
    const query = topicQuery.value.trim().toLowerCase()
    const match = topicOptions.value.find(option => option.label.toLowerCase() === query)
    if (match) addTopic(match.value)
}

function removeTopic(topicId: string) {
    selectedTopics.value = selectedTopics.value.filter(topic => topic !== topicId)
}

function toggleContentType(type: ContentType) {
    selectedTypes.value = selectedTypes.value.includes(type)
        ? selectedTypes.value.filter(selected => selected !== type)
        : [...selectedTypes.value, type]
}

function resetBuilder() {
    feedName.value = ""
    feedDescription.value = ""
    selectedUsers.value = []
    selectedTopics.value = []
    selectedTypes.value = []
    mode.value = "any"
    sort.value = "hot"
    visibility.value = "private"
}

async function loadFeed(id: string) {
    try {
        const savedFeed = await useApi<Feed>(`/api/feed/${id}`, { method: "GET" })
        if (feedId.value !== id) return

        let resolvedUsers: User[] = []
        if (savedFeed.users.length > 0) {
            if (users.status.value !== "success") await users.refresh()
            if (feedId.value !== id) return

            if (users.status.value !== "success") {
                loadError.value = "Unable to load the users selected by this feed."
                hints.addError(loadError.value)
                return
            }

            const usersById = new Map((users.data.value ?? []).map(user => [user.id, user]))
            const matches = savedFeed.users.map(user => usersById.get(user.id))
            if (matches.some(user => user === undefined)) {
                loadError.value = "Some users selected by this feed are unavailable, so it cannot be edited."
                hints.addError(loadError.value)
                return
            }
            resolvedUsers = matches.filter((user): user is User => user !== undefined)
        }

        if (feedId.value !== id) return
        feedName.value = savedFeed.name
        feedDescription.value = savedFeed.description
        selectedUsers.value = resolvedUsers
        selectedTopics.value = [...savedFeed.topics]
        selectedTypes.value = [...savedFeed.types]
        mode.value = savedFeed.mode
        sort.value = savedFeed.sort
        visibility.value = savedFeed.visibility
        loadedFeedId.value = id
    }
    catch (error: unknown) {
        if (feedId.value !== id) return
        loadError.value = "Unable to load this saved feed."
        hints.addHttpError(error, loadError.value)
    }
    finally {
        if (feedId.value === id) loadingFeed.value = false
    }
}

watch(feedId, (id) => {
    resetBuilder()
    loadedFeedId.value = undefined
    loadError.value = undefined

    if (!id) {
        loadingFeed.value = false
        return
    }

    loadingFeed.value = true
    if (ENV.isClient()) void loadFeed(id)
}, { immediate: true })

async function saveFeed() {
    if (saving.value) return

    const editingFeedId = feedId.value
    if (editingFeedId && loadedFeedId.value !== editingFeedId) {
        hints.addError("Wait for the feed to finish loading before saving.")
        return
    }

    if (!feedName.value.trim()) {
        hints.addError("Enter a name for this feed.")
        return
    }

    if (!feedDescription.value.trim()) {
        hints.addError("Enter a description for this feed.")
        return
    }

    if (selectedUsers.value.length === 0 && selectedTopics.value.length === 0 && selectedTypes.value.length === 0) {
        hints.addError("Select at least one user, topic, or content type.")
        return
    }

    saving.value = true
    try {
        const savedFeed = await useApi<Feed>(
            editingFeedId ? `/api/feed/${editingFeedId}/update` : "/api/feed/add",
            {
            body: {
                name: feedName.value,
                description: feedDescription.value,
                users: selectedUsers.value.map(user => user.id),
                topics: selectedTopics.value,
                types: selectedTypes.value,
                mode: mode.value,
                sort: sort.value,
                visibility: visibility.value,
            } satisfies SavedFeedInput,
            },
        )
        hints.addSuccess(`${editingFeedId ? "Updated" : "Saved"} "${savedFeed.name}".`)
    }
    catch (error: unknown) {
        hints.addHttpError(error, `Unable to ${editingFeedId ? "update" : "save"} feed.`)
        return
    }
    finally {
        saving.value = false
    }
}
</script>

<template>
    <article class="content-width column g-2 p-4 f-1">
        <header class="row wrap inline between g-2">
            <h1>{{ feedId ? "Edit Feed" : "Feed Builder" }}</h1>
            <div class="row inline g-2">
                <button class="link" @click="navigateTo('/feeds/saved')">
                    Your Feeds
                </button>
                <ButtonSpinner
                    type="button"
                    class="success"
                    :loading="saving || loadingFeed"
                    :disabled="Boolean(loadError) || (Boolean(feedId) && loadedFeedId !== feedId)"
                    @click="saveFeed"
                >
                    <i class="fa-solid fa-floppy-disk"></i>
                    <span>{{ feedId ? "Update" : "Save" }}</span>
                </ButtonSpinner>
            </div>
        </header>
        <p v-if="loadingFeed" class="box p-4" role="status">Loading feed...</p>
        <p v-else-if="loadError" class="box negative p-4" role="alert">{{ loadError }}</p>
        <div v-else class="box column g-4 p-5 f-1">
            <div class="row wrap g-4">
                <div class="field f-3">
                    <label :for="nameInputId">Name</label>
                    <input :id="nameInputId" v-model="feedName" type="text" placeholder="Name this feed..." autocomplete="off">
                </div>
                <div class="field f-1 b-0">
                    <label :for="visibilityInputId">Visibility</label>
                    <select :id="visibilityInputId" v-model="visibility">
                        <option value="private">Private</option>
                        <option value="public">Public</option>
                    </select>
                </div>
                <div class="field f-1 b-0">
                    <label :for="modeInputId">Match Mode</label>
                    <select :id="modeInputId" v-model="mode">
                        <option value="any">Any</option>
                        <option value="all">All</option>
                    </select>
                </div>
                <div class="field f-1 b-0">
                    <label :for="sortInputId">Default Sort</label>
                    <select :id="sortInputId" v-model="sort">
                        <option value="new">New</option>
                        <option value="hot">Hot</option>
                        <option value="top">Top</option>
                    </select>
                </div>
            </div>
            <div class="field">
                <div class="row inline g-2 mb-2 tag-selection">
                    <label class="mb-0" :for="topicInputId">Topics</label>
                    <ul v-if="selectedTopics.length" class="row inline g-1 f-1 selected-tags" aria-label="Selected topics" aria-live="polite">
                        <li v-for="topic in selectedTopics" :key="topic">
                            <TopicTag :topic="topic" disable @click="removeTopic(topic)" />
                        </li>
                    </ul>
                </div>
                <Autocomplete
                    :id="topicInputId"
                    v-model="topicQuery"
                    mode="search"
                    placeholder="Search topics..."
                    spellcheck="false"
                    :options="topicOptions"
                    :loading="topics.status.value === 'pending'"
                    @select="addTopic"
                    @enter="addTopicFromQuery"
                />
                <p v-if="topics.status.value === 'error'" class="negative mt-2" role="alert">Unable to load topics.</p>
            </div>
            <div class="field">
                <div class="row inline g-2 mb-2 tag-selection">
                    <label class="mb-0" :for="userInputId">Users</label>
                    <ul v-if="selectedUsers.length" class="row inline g-1 f-1 selected-tags" aria-label="Selected users" aria-live="polite">
                        <li v-for="user in selectedUsers" :key="user.id">
                            <UserTag :user="user" disable @click="removeUser(user.id)" />
                        </li>
                    </ul>
                </div>
                <Autocomplete
                    :id="userInputId"
                    v-model="userQuery"
                    mode="search"
                    placeholder="Search users..."
                    maxlength="32"
                    spellcheck="false"
                    :options="userOptions"
                    :loading="users.status.value === 'pending'"
                    @select="addUser"
                    @enter="addUserFromQuery"
                />
                <p v-if="users.status.value === 'error'" class="negative mt-2" role="alert">Unable to load users.</p>
            </div>
            <div class="field" role="group" :aria-labelledby="contentTypesLabelId">
                <span :id="contentTypesLabelId" class="fw-bold mb-2">Included Content</span>
                <ul class="row wrap g-2">
                    <li v-for="type in contentTypeOptions" :key="type.value">
                        <button
                            type="button"
                            class="tag"
                            :class="{ selected: selectedTypes.includes(type.value) }"
                            :aria-pressed="selectedTypes.includes(type.value)"
                            @click="toggleContentType(type.value)"
                        >
                            {{ type.label }}
                        </button>
                    </li>
                </ul>
            </div>
            <MarkdownEditor bounded class="f-1" label="Description" :rows="3" :max-length="256" placeholder="Describe the theme or content of this feed..." v-model="feedDescription" />
        </div>
    </article>
</template>

<style scoped lang="scss">
.tag-selection label {
    line-height: 1.5rem;
}

.selected-tags {
    min-width: 0;
    overflow-x: auto;
}
</style>
