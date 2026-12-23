<script setup lang="ts">
import type { Publication } from "@@/shared/types"
import type { PublicationDraftInput } from "@@/shared/types/requests"
import { rules } from "@@/shared/utils/Validator"

const hints = useHints()

const { data: publication, status, error, refresh } = await useAuthenticatedDatasource<Publication>("/api/admin/publication")

const creating = ref(false)
const form = reactive({ name: "" })
    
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
</script>

<template>
    <article class="content-width column g-3 p-4">
        <header class="row wrap inline between g-2">
            <h1 id="publication-name" class="text break">
                {{ publication?.name || "Publication" }}
            </h1>
            <div class="row g-2">
                <NuxtLink class="button primary" to="/publication/profile/editor">
                    <i class="fa-solid fa-edit" aria-hidden="true"></i>
                    <span>Edit</span>
                </NuxtLink>
                <ButtonSpinner class="primary" :loading="status === 'pending'" :disabled="creating" @click="refresh()">
                    <i class="fa-solid fa-rotate" aria-hidden="true"></i>
                    <span>Refresh</span>
                </ButtonSpinner>
            </div>
        </header>
        <template v-if="!publication">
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
            <div class="row wrap g-1">
                <Tag class="info capitalize f-1" :label="publication.status" />
                <UserTag class="f-1" :user="publication.owner" />
                <DurationTag :time="publication.createdAt" />
            </div>
            <Markdown v-if="publication.description" compact class="content" :content="publication.description" />
            <section v-if="publication.contributors.length" class="column g-1" aria-label="Publication contributors">
                <h2>Contributors</h2>
                <ul class="column g-2">
                    <li v-for="contributor in publication.contributors" :key="contributor.id">
                        <UserTag :user="contributor" />
                    </li>
                </ul>
            </section>
        </section>
    </article>
</template>

<style scoped lang="scss">
h1 {
    overflow-wrap: anywhere;
}
</style>
