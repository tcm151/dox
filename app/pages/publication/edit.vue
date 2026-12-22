<script setup lang="ts">
import type { Publication, User } from "@@/shared/types"
import type { PublicationUpdateInput } from "@@/shared/types/requests"
import { rules } from "@@/shared/utils/Validator"

const hints = useHints()
const settings = useSettings()
const { publication, publicationStatus, refresh } = useAdminPublication()
const users = useDatasource<User[]>("/api/user")

const addingContributor = ref(false)
const branding = ref<PublicationUpdateInput>()
const savingBranding = ref(false)
const contributorQuery = ref("")
const selectedContributor = ref<User>()
const contributorBusy = ref(false)
const contributorInputId = useId()

watch(publication, (current) => {
    if (!current) {
        branding.value = undefined
        return
    }

    const { name, description, prompt } = current
    branding.value = {
        name,
        description: description ?? "",
        prompt: {
            visible: prompt.visible,
            heading: prompt.heading ?? "",
            message: prompt.message ?? "",
        },
    }
}, { immediate: true })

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

async function saveBranding() {
    const draft = branding.value
    if (!draft || savingBranding.value || contributorBusy.value) return

    const input: PublicationUpdateInput = {
        name: draft.name.trim(),
        description: draft.description?.trim() ? draft.description : undefined,
        prompt: {
            visible: draft.prompt.visible,
            heading: draft.prompt.heading?.trim() || undefined,
            message: draft.prompt.message?.trim() || undefined,
        },
    }

    const validation = useValidation()
        .match(input.name, rules.publication.name, "Name")
        .match(input.description ?? "", rules.publication.description, "Description")
        .match(input.prompt.heading ?? "", rules.publication.promptHeading, "Prompt Heading")
        .match(input.prompt.message ?? "", rules.publication.promptMessage, "Prompt Message")

    if (!validation.report()) return

    savingBranding.value = true
    try {
        publication.value = await useApi<Publication>("/api/admin/publication/update", {
            method: "POST",
            body: input,
        })
        hints.addSuccess("Publication branding updated.")
    }
    catch (error) {
        hints.addError("Unable to update publication branding.", error)
    }
    finally {
        savingBranding.value = false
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
    const current = publication.value
    if (contributorBusy.value || savingBranding.value || !current) return
    if (!selectedContributor.value) {
        hints.addWarning("Select a user from the autocomplete results.")
        return
    }

    contributorBusy.value = true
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
        contributorBusy.value = false
    }
}

async function removeContributor(userId: string) {
    const current = publication.value
    if (contributorBusy.value || savingBranding.value || !current) return

    contributorBusy.value = true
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
        contributorBusy.value = false
    }
}
</script>

<template>
    <article class="content-width column g-3 p-4">
        <h1>Edit Publication</h1>
        <template v-if="publicationStatus">
            <StatusBanner :status="publicationStatus" class="p-3" />
            <button v-if="publicationStatus.role === 'alert'" type="button" class="primary" @click="refresh()">Retry</button>
        </template>
        <template v-else-if="!publication">
            <p>Create a publication before editing its branding or contributors.</p>
            <NuxtLink class="button primary" to="/publication/profile">Go to Profile</NuxtLink>
        </template>
        <template v-else-if="branding">
            <form class="box column g-3 p-4" @submit.prevent="saveBranding">
                <h2>Edit Branding</h2>
                <fieldset class="column g-2" :disabled="savingBranding">
                    <label class="field g-1">
                        <span>Name</span>
                        <input v-model="branding.name" type="text" v-bind="rules.publication.name.html" required>
                    </label>
                    <MarkdownEditor label="Description" :rows="4" :max-length="rules.publication.description.maxLength" :disabled="savingBranding" v-model="branding.description" />
                    <div class="field g-1">
                        <Toggle label="Show Newsletter Prompt" v-model:enabled="branding.prompt.visible" />
                        <span class="tip">This only changes whether the prompt appears on the homepage. It does not enable signups.</span>
                    </div>
                    <label class="field g-1">
                        <span>Prompt Heading</span>
                        <input v-model="branding.prompt.heading" type="text" v-bind="rules.publication.promptHeading.html">
                        <span class="tip">Leave blank to use the default heading.</span>
                    </label>
                    <label class="field g-1">
                        <span>Prompt Message</span>
                        <textarea v-model="branding.prompt.message" rows="3" v-bind="rules.publication.promptMessage.html"></textarea>
                    </label>
                </fieldset>
                <div class="row wrap g-2">
                    <ButtonSpinner class="primary" type="submit" :loading="savingBranding" :disabled="contributorBusy">Save Branding</ButtonSpinner>
                    <button class="secondary" type="button" :disabled="savingBranding || contributorBusy" @click="navigateTo('/publication/profile')">Cancel</button>
                </div>
            </form>
            <section class="box column g-2 p-4" aria-labelledby="edit-publication-contributors">
                <header class="row wrap inline between g-2">
                    <h2 id="edit-publication-contributors">Contributors</h2>
                    <button v-if="settings.app.publications.contributors" class="primary" type="button" @click="addingContributor = !addingContributor">
                        <i class="fa-solid fa-plus" aria-hidden="true"></i>
                        <span>Add Contributor</span>
                    </button>
                </header>
                <form v-if="settings.app.publications.contributors && addingContributor" class="column g-2" @submit.prevent="addContributor">
                    <label class="field row g-2">
                        <Autocomplete :id="contributorInputId" class="f-1" mode="search" placeholder="Search users..." maxlength="32" spellcheck="false" :options="contributorOptions" :loading="users.status.value === 'pending'" @select="selectContributor" v-model="contributorQuery" />
                        <ButtonSpinner class="primary" type="submit" :loading="contributorBusy" :disabled="savingBranding || !selectedContributor">
                            <i class="fa-solid fa-user-plus" aria-hidden="true"></i>
                            <span>Add</span>
                        </ButtonSpinner>
                    </label>
                    <p v-if="users.status.value === 'error'" class="negative" role="alert">Unable to load users.</p>
                </form>
                <ul v-if="publication.contributors.length" class="column g-2">
                    <li v-for="contributor in publication.contributors" :key="contributor.id" class="row g-1">
                        <UserTag class="f-1" :user="contributor" />
                        <button class="danger tag" type="button" :aria-label="`Remove ${contributor.name}`" :disabled="contributorBusy || savingBranding" @click="removeContributor(contributor.id)">
                            <i class="fa-solid fa-user-minus" aria-hidden="true"></i>
                        </button>
                    </li>
                </ul>
                <p v-else>No contributors have been added.</p>
            </section>
        </template>
    </article>
</template>
