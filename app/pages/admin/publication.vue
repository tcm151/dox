<script setup lang="ts">
import type { AppSettings, Publication, User } from "@@/shared/types"
import type { PublicationDraftInput } from "@@/shared/types/requests"
import { rules } from "@@/shared/utils/Validator"

definePageMeta({
    middleware: async () => {
        const settings = await useApi<AppSettings>("/api/settings/default", { method: "GET" })
        if (!settings.publications.enabled) {
            return navigateTo("/admin/settings")
        }
    },
})

const hints = useHints()
const { data: publication, pending, error, refresh } = await useAuthenticatedDatasource<Publication | undefined>("/api/admin/publication")
const users = await useDatasource<User[]>("/api/user")


const addingContributor = ref(false)
function toggleAddContributor() {
    addingContributor.value = !addingContributor.value
}

const creating = ref(false)
const contributorQuery = ref("")
const selectedContributor = ref<User>()
const contributorBusy = ref(false)
const form = reactive({ name: "" })
const contributorInputId = useId()

const contributorOptions = computed(() => {
    const query = contributorQuery.value.trim().toLowerCase()
    if (!query) return []

    const existing = new Set(publication.value?.contributors.map(user => user.id) ?? [])
    return (users.data.value ?? [])
        .filter(user => !existing.has(user.id) && user.name.toLowerCase().includes(query))
        .map(user => ({ label: user.name, value: user.id }))
})

watch(contributorQuery, (query) => {
    if (selectedContributor.value && query !== selectedContributor.value.name) {
        selectedContributor.value = undefined
    }
})

const publicationStatus = computed(() => {
    if (pending.value) return { message: "Loading publication...", color: "info", role: "status" }
    if (error.value) return { message: "Unable to load the publication.", color: "danger", role: "alert" }
})

async function createPublication() {
    if (creating.value) return

    const draft: PublicationDraftInput = { name: form.name.trim() }
    if (!draft.name) {
        hints.addWarning("Enter a publication name.")
        return
    }

    creating.value = true
    try {
        publication.value = await useApi<Publication>("/api/admin/publication/create", {
            method: "POST",
            body: draft,
        })
        form.name = ""
        hints.addSuccess("Publication created.")
    }
    catch (error) {
        hints.addError("Unable to create the publication.", error)
    }
    finally {
        creating.value = false
    }
}

function selectContributor(userId: string) {
    const user = users.data.value?.find(candidate => candidate.id === userId)
    if (!user) {
        hints.addError("Unable to select that user. Please search again.")
        return
    }

    selectedContributor.value = user
    contributorQuery.value = user.name
}

async function addContributor() {
    if (contributorBusy.value || !publication.value) return
    if (!selectedContributor.value) {
        hints.addWarning("Select a user from the autocomplete results.")
        return
    }

    contributorBusy.value = true
    try {
        publication.value = await useApi<Publication>("/api/admin/publication/contributors/add", {
            method: "POST",
            body: { user: selectedContributor.value.id },
        })
        contributorQuery.value = ""
        selectedContributor.value = undefined
        hints.addSuccess("Publication contributor added.")
    }
    catch (error) {
        hints.addError("Unable to add the publication contributor.", error)
    }
    finally {
        contributorBusy.value = false
    }
}

async function removeContributor(userId: string) {
    if (contributorBusy.value) return

    contributorBusy.value = true
    try {
        publication.value = await useApi<Publication>("/api/admin/publication/contributors/remove", {
            method: "POST",
            body: { user: userId },
        })
        hints.addSuccess("Publication contributor removed.")
    }
    catch (error) {
        hints.addError("Unable to remove the publication contributor.", error)
    }
    finally {
        contributorBusy.value = false
    }
}
</script>

<template>
    <article class="content-width column g-3 p-4">
        <header class="row wrap inline between g-2">
            <h1>{{ publication?.name || "Publication" }}</h1>
            <div class="row g-2">
                <button class="primary" @click="toggleAddContributor">
                    <i class="fa-solid fa-plus" aria-hidden="true"></i>
                    <span>Add Contributor</span>
                </button>
                <ButtonSpinner class="primary" :loading="pending" @click="refresh()">
                    <i class="fa-solid fa-rotate" aria-hidden="true"></i>
                    <span>Refresh</span>
                </ButtonSpinner>
            </div>
        </header>
        <StatusBanner v-if="publicationStatus" :status="publicationStatus" class="p-3" />
        <template v-else-if="!publication">
            <p>The server does not have a publication yet.</p>
            <form class="box column g-2 p-4" @submit.prevent="createPublication">
                <h2>Create Publication</h2>
                <label class="field g-1">
                    <span>Name</span>
                    <input v-model="form.name" type="text" v-bind="rules.publication.name.html" required>
                </label>
                <ButtonSpinner class="primary" type="submit" :loading="creating" :disabled="creating">
                    <i class="fa-solid fa-plus" aria-hidden="true"></i>
                    <span>Create Publication</span>
                </ButtonSpinner>
            </form>
        </template>
        <section v-else class="box column g-2 p-4" aria-labelledby="publication-name">
            <div class="row g-1">
                <Tag class="info capitalize f-1" :label="publication.status" />
                <UserTag class="f-1" :user="publication.owner" />
                <DurationTag :time="publication.createdAt" />
            </div>
            <p v-if="publication.description">
                {{ publication.description }}
            </p>
            <section v-if="publication.contributors.length" class="column g-1" aria-label="Publication contributors">
                <h3>Contributors</h3>
                <ul v-if="publication.contributors.length" class="column g-2">
                    <li v-for="contributor in publication.contributors" :key="contributor.id" class="row g-1">
                        <UserTag class="f-1" :user="contributor" />
                        <button class="danger tag" :disabled="contributorBusy" @click="removeContributor(contributor.id)">
                            <i class="fa-solid fa-user-minus" aria-hidden="true"></i>
                        </button>
                    </li>
                </ul>
            </section>
        </section>
        <section v-if="addingContributor" class="box p-4">
            <form class="column g-2" @submit.prevent="addContributor">
                <label class="field row g-2">
                    <Autocomplete
                        :id="contributorInputId"
                        class="f-1"
                        mode="search"
                        placeholder="Search users..."
                        maxlength="32"
                        spellcheck="false"
                        :options="contributorOptions"
                        :loading="users.status.value === 'pending'"
                        @select="selectContributor"
                        v-model="contributorQuery"
                    />
                    <ButtonSpinner class="primary" type="submit" :loading="contributorBusy" :disabled="contributorBusy || !selectedContributor">
                        <i class="fa-solid fa-user-plus" aria-hidden="true"></i>
                        <span>Add</span>
                    </ButtonSpinner>
                </label>
                <p v-if="users.status.value === 'error'" class="negative" role="alert">Unable to load users.</p>
            </form>
        </section>
    </article>
</template>
