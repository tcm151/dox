<script setup lang="ts">
import type { AppSettings, Publication, User } from "@@/shared/types"
import type { PublicationDraftInput, PublicationUpdateInput } from "@@/shared/types/requests"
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
const branding = ref<PublicationUpdateInput>()
const savingBranding = ref(false)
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

function editBranding() {
    if (!publication.value) return

    const { name, description, prompt } = publication.value
    branding.value = {
        name,
        description: description ?? "",
        prompt: {
            visible: prompt.visible,
            heading: prompt.heading ?? "",
            message: prompt.message ?? "",
        },
    }
}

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
        branding.value = undefined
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
    if (contributorBusy.value || savingBranding.value || !publication.value) return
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
    if (contributorBusy.value || savingBranding.value) return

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
            <h1 id="publication-name" class="text break">{{ publication?.name || "Publication" }}</h1>
            <div class="row g-2">
                <button class="primary" @click="toggleAddContributor">
                    <i class="fa-solid fa-plus" aria-hidden="true"></i>
                    <span>Add Contributor</span>
                </button>
                <ButtonSpinner class="primary" :loading="pending" :disabled="savingBranding" @click="refresh()">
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
            <form v-if="branding" class="column g-3" @submit.prevent="saveBranding">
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
                    <button class="secondary" type="button" :disabled="savingBranding" @click="branding = undefined">Cancel</button>
                </div>
            </form>
            <template v-else>
                <Markdown v-if="publication.description" class="content" :content="publication.description" />
                <div class="row">
                    <button class="secondary" type="button" @click="editBranding">Edit Branding</button>
                </div>
            </template>
            <section v-if="publication.contributors.length" class="column g-1" aria-label="Publication contributors">
                <h3>Contributors</h3>
                <ul v-if="publication.contributors.length" class="column g-2">
                    <li v-for="contributor in publication.contributors" :key="contributor.id" class="row g-1">
                        <UserTag class="f-1" :user="contributor" />
                        <button class="danger tag" :disabled="contributorBusy || savingBranding" @click="removeContributor(contributor.id)">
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
                    <ButtonSpinner class="primary" type="submit" :loading="contributorBusy" :disabled="savingBranding || !selectedContributor">
                        <i class="fa-solid fa-user-plus" aria-hidden="true"></i>
                        <span>Add</span>
                    </ButtonSpinner>
                </label>
                <p v-if="users.status.value === 'error'" class="negative" role="alert">Unable to load users.</p>
            </form>
        </section>
        <PublicationAnalytics v-if="publication && !error" />
    </article>
</template>

<style scoped lang="scss">
h1 {
    overflow-wrap: anywhere;
}
</style>
