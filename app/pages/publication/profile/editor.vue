<script setup lang="ts">
import type { Publication } from "@@/shared/types"
import type { PublicationDraftInput, PublicationUpdateInput } from "@@/shared/types/requests"
import { rules } from "@@/shared/utils/Validator"

const hints = useHints()

const { data: publication, status, error, refresh } = await useAuthenticatedDatasource<Publication>("/api/admin/publication")

const name = ref("")
const creating = ref(false)
const details = ref<PublicationUpdateInput>()
const saving = ref(false)

watch(publication, (current) => {
    if (!current) {
        details.value = undefined
        return
    }

    const { name, description, prompt } = current
    details.value = {
        name,
        description: description ?? "",
        prompt: {
            visible: prompt.visible,
            heading: prompt.heading ?? "",
            message: prompt.message ?? "",
        },
    }
}, { immediate: true })

async function createPublication() {
    if (creating.value) return

    const draft: PublicationDraftInput = { name: name.value.trim() }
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
    }
    catch (error) {
        hints.addError("Unable to create the publication.", error)
        return
    }
    finally {
        creating.value = false
    }

    hints.addSuccess("Publication created.")
    await navigateTo("/publication/profile", { replace: true })
}

async function save() {
    const draft = details.value
    if (!draft || saving.value) return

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

    saving.value = true
    try {
        publication.value = await useApi<Publication>("/api/admin/publication/update", {
            method: "POST",
            body: input,
        })
        hints.addSuccess("Publication updated.")
    }
    catch (error) {
        hints.addError("Unable to update publication.", error)
    }
    finally {
        saving.value = false
    }
}
</script>

<template>
    <article class="content-width column g-3 p-4">
        <header class="row wrap inline between g-2">
            <h1 v-if="publication">Edit Publication</h1>
            <h1 v-else>Publication Setup</h1>
            <div v-if="publication" class="row g-2">
                <button class="secondary" type="button" :disabled="saving" @click="navigateTo('/publication/profile')">
                    <i class="fa-solid fa-arrow-left" aria-hidden="true"></i>
                    <span>Back</span>
                </button>
                <ButtonSpinner class="primary" type="button" :loading="saving" @click="save">
                    <i class="fa-solid fa-save" aria-hidden="true"></i>
                    <span>Save</span>
                </ButtonSpinner>
            </div>
        </header>
        <template v-if="error">
            <StatusBanner :status="{ message: 'Unable to load the publication.', color: 'danger', role: 'alert' }" class="p-3" />
            <button type="button" class="primary" @click="refresh()">Retry</button>
        </template>
        <StatusBanner v-else-if="status === 'idle' || status === 'pending'" :status="{ message: 'Loading publication...', color: 'info', role: 'status' }" class="p-3" />
        <div v-else-if="!publication" class="box column g-2 p-4">
            <label class="field g-1">
                <span>Name</span>
                <input v-model="name" type="text" v-bind="rules.publication.name.html" required>
            </label>
            <ButtonSpinner class="primary" type="button" :loading="creating" @click="createPublication">
                <i class="fa-solid fa-plus" aria-hidden="true"></i>
                <span>Create Publication</span>
            </ButtonSpinner>
        </div>
        <div v-else-if="details" class="box p-4">
            <label class="field g-1">
                <span>Name</span>
                <input v-model="details.name" type="text" v-bind="rules.publication.name.html" required>
            </label>
            <MarkdownEditor label="Description" :rows="4" :max-length="rules.publication.description.maxLength" :disabled="saving" v-model="details.description" />
            <hr>
            <div class="field row inline between g-1">
                <span>Subscriber Prompt</span>
                <Toggle class="mb-2" ariaLabel="Subscriber Prompt" v-model:enabled="details.prompt.visible" />
            </div>
            <template v-if="details.prompt.visible">
                <label class="field g-1">
                    <span>Title</span>
                    <input v-model="details.prompt.heading" type="text" v-bind="rules.publication.promptHeading.html">
                </label>
                <label class="field g-1">
                    <span>Message</span>
                    <textarea v-model="details.prompt.message" rows="3" v-bind="rules.publication.promptMessage.html"></textarea>
                </label>
            </template>
        </div>
    </article>
</template>

<style scoped lang="scss">
.field:not(:last-child) {
    margin-bottom: 0.75rem;
}
</style>