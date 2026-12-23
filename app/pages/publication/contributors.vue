<script setup lang="ts">
import type { Publication, User } from "@@/shared/types"
import type { PublicationUpdateInput } from "@@/shared/types/requests"
import { rules } from "@@/shared/utils/Validator"

const hints = useHints()
const settings = useSettings()

const users = useDatasource<User[]>("/api/user")
const { data: publication, status, error, refresh } = await useAuthenticatedDatasource<Publication>("/api/admin/publication")

const contributorQuery = ref("")
const loading = ref(false)
const showAdd = ref(false)
const selectedContributor = ref<User>()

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
    const current = publication.value
    if (loading.value || !current) return
    if (!selectedContributor.value) {
        hints.addWarning("Select a user from the autocomplete results.")
        return
    }

    loading.value = true
    try {
        const updated = await useApi<Publication>("/api/admin/publication/contributors/add", {
            method: "POST",
            body: { user: selectedContributor.value.id },
        })
        current.contributors = updated.contributors
        contributorQuery.value = ""
        selectedContributor.value = undefined
        hints.addSuccess("Publication contributor added.")
    }
    catch (error) {
        hints.addError("Unable to add the publication contributor.", error)
    }
    finally {
        loading.value = false
    }
}

async function removeContributor(userId: string) {
    const current = publication.value
    if (loading.value || !current) return

    loading.value = true
    try {
        const updated = await useApi<Publication>("/api/admin/publication/contributors/remove", {
            method: "POST",
            body: { user: userId },
        })
        current.contributors = updated.contributors
        hints.addSuccess("Publication contributor removed.")
    }
    catch (error) {
        hints.addError("Unable to remove the publication contributor.", error)
    }
    finally {
        loading.value = false
    }
}
</script>

<template>
    <article class="content-width column g-3 p-4">
        <header class="row wrap inline between g-2">
            <h1>Contributors</h1>
            <div class="row g-2">
                <button v-if="settings.app.publications.contributors" class="primary" type="button" @click="showAdd = !showAdd">
                    <i class="fa-solid fa-plus" aria-hidden="true"></i>
                    <span>Add</span>
                </button>
                <ButtonSpinner v-if="publication" class="primary" :loading="status === 'pending'" @click="refresh">
                    <i class="fa-solid fa-rotate" aria-hidden="true"></i>
                    <span>Refresh</span>
                </ButtonSpinner>
            </div>
        </header>
        <template v-if="!publication">
            <p>Create a publication before editing its branding or contributors.</p>
            <NuxtLink class="button primary" to="/publication/profile">Go to Profile</NuxtLink>
        </template>
        <section v-else class="box column g-4 p-4">
            <form v-if="settings.app.publications.contributors && showAdd" class="column g-2" @submit.prevent="addContributor">
                <label class="field row g-2">
                    <Autocomplete class="f-1" mode="search" placeholder="Search users..." maxlength="32" spellcheck="false" :options="contributorOptions" :loading="users.status.value === 'pending'" @select="selectContributor" v-model="contributorQuery" />
                    <ButtonSpinner class="secondary" type="submit" :loading="loading" :disabled="!selectedContributor">
                        <i class="fa-solid fa-user-plus" aria-hidden="true"></i>
                        <span>Submit</span>
                    </ButtonSpinner>
                </label>
                <p v-if="users.status.value === 'error'" class="negative" role="alert">
                    Unable to load users.
                </p>
            </form>
            <ul v-if="publication.contributors.length" class="column g-2">
                <li v-for="contributor in publication.contributors" :key="contributor.id" class="row g-1">
                    <UserTag class="f-1" :user="contributor" />
                    <button class="danger tag" type="button" :aria-label="`Remove ${contributor.name}`" :disabled="loading" @click="removeContributor(contributor.id)">
                        <i class="fa-solid fa-user-minus" aria-hidden="true"></i>
                    </button>
                </li>
            </ul>
            <p v-else class="text center">
                No contributors have been added yet.
            </p>
        </section>
    </article>
</template>
