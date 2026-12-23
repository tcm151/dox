<script setup lang="ts">
import type { Publication } from "@@/shared/types"

const { data: publication, status, refresh } = await useAuthenticatedDatasource<Publication>("/api/admin/publication")
</script>

<template>
    <article class="content-width column g-3 p-4">
        <header class="row wrap inline between g-2">
            <h1 id="publication-name" class="text break">
                {{ publication?.name || "Publication" }}
            </h1>
            <div class="row g-2">
                <NuxtLink v-if="publication" class="button primary" to="/publication/profile/editor">
                    <i class="fa-solid fa-edit" aria-hidden="true"></i>
                    <span>Edit</span>
                </NuxtLink>
                <ButtonSpinner class="primary" :loading="status === 'pending'" @click="refresh()">
                    <i class="fa-solid fa-rotate" aria-hidden="true"></i>
                    <span>Refresh</span>
                </ButtonSpinner>
            </div>
        </header>
        <section v-if="publication" class="box column g-2 p-4" aria-labelledby="publication-name">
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
