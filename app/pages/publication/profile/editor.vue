<script setup lang="ts">
import type { Publication, User } from "@@/shared/types"
import type { PublicationUpdateInput } from "@@/shared/types/requests"
import { rules } from "@@/shared/utils/Validator"

const hints = useHints()

const { data: publication, status, error, refresh } = await useAuthenticatedDatasource<Publication>("/api/admin/publication")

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
            <h1>Edit Publication</h1>
            <div class="row g-2">
                <button class="secondary" type="button" :disabled="saving" @click="navigateTo('/publication/profile')">
                    <i class="fa-solid fa-arrow-left" aria-hidden="true"></i>
                    <span>Back</span>
                </button>
                <ButtonSpinner class="primary" type="submit" :loading="saving" :disabled="saving" @click="save">
                    <i class="fa-solid fa-save" aria-hidden="true"></i>
                    <span>Save</span>
                </ButtonSpinner>
            </div>
        </header>
        <template v-if="!publication">
            <p>Create a publication before editing its branding or contributors.</p>
            <NuxtLink class="button primary" to="/publication/profile">Go to Profile</NuxtLink>
        </template>
        <template v-else-if="details">
            <form class="box p-4" @submit.prevent="save">
                    <label class="field g-1">
                        <span>Name</span>
                        <input v-model="details.name" type="text" v-bind="rules.publication.name.html" required>
                    </label>
                    <MarkdownEditor label="Description" :rows="4" :max-length="rules.publication.description.maxLength" :disabled="saving" v-model="details.description" />
                    <hr>
                    <label class="field row inline between g-1">
                        <span>Subscriber Prompt</span>
                        <Toggle class="mb-2" v-model:enabled="details.prompt.visible" />
                    </label>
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
            </form>
        </template>
    </article>
</template>

<style scoped lang="scss">
.field:not(:last-child) {
    margin-bottom: 0.75rem;
}
</style>