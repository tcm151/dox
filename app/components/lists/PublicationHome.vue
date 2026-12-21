<script setup lang="ts">
import type { Publication } from "@@/shared/types"
import type { PostPreview } from "@@/shared/types/previews"

const publication = await useDatasource<Pick<Publication, "id" | "name" | "description"> | undefined>("/api/publication")
const posts = useFeedDatasource<PostPreview>("/api/publication/posts", {
    sorting: true,
})

const alerts = useAlerts()

const publicationStatus = computed(() => {
    if (publication.pending.value) return { message: "Loading publication...", color: "info", role: "status" }
    if (publication.error.value) return { message: "Unable to load the publication.", color: "danger", role: "alert" }
    if (!publication.data.value) return { message: "The publication has not been set up yet.", color: "info", role: "status" }
})

async function addPublicationAlert() {
    await alerts.add({
        target: publication.data.value!.id
    })
}

</script>

<template>
    <article class="content-width column g-2 p-4">
        <StatusBanner v-if="publicationStatus" :status="publicationStatus" class="p-4" />
        <template v-else-if="publication.data.value">
            <section class="box column g-1 p-4">
                <header class="row inline between">
                    <h1>{{ publication.data.value.name }}</h1>
                    <div class="row g-2">
                        <button class="small" @click="addPublicationAlert">
                            <i class="fa-solid fa-bell"></i>
                        </button>
                        <button class="small">
                            <i class="fa-solid fa-ellipsis"></i>
                        </button>
                    </div>
                </header>
                <Markdown v-if="publication.data.value.description" class="content" :content="publication.data.value.description" />
            </section>
            <Feed :items="posts">
                <template #item="post">
                    <PostPreview :post="post" />
                </template>
            </Feed>
        </template>
    </article>
</template>
