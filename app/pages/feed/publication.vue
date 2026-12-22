<script setup lang="ts">
import type { PostPreview, PublicationDetails } from "@@/shared/types/previews"

const { data: publication, pending, error } = await useDatasource<PublicationDetails | undefined>("/api/publication")
const posts = useFeedDatasource<PostPreview>("/api/publication/posts", {
    sorting: true,
})

const publicationStatus = computed(() => {
    if (pending.value) return { message: "Loading publication...", color: "info", role: "status" }
    if (error.value) return { message: "Unable to load the publication.", color: "danger", role: "alert" }
    if (!publication.value) return { message: "The publication has not been set up yet.", color: "info", role: "status" }
})
</script>

<template>
    <article class="content-width column g-2 p-4">
        <StatusBanner v-if="publicationStatus" :status="publicationStatus" class="p-4" />
        <template v-else-if="publication">
            <section class="box column g-1 p-4">
                <header class="row inline between">
                    <h1 class="text break">{{ publication.name }}</h1>
                    <div class="row g-2">
                        <AlertBell :target="publication.id" />
                        <button class="small">
                            <i class="fa-solid fa-ellipsis"></i>
                        </button>
                    </div>
                </header>
                <Markdown v-if="publication.description" class="content" :content="publication.description" />
            </section>
            <Feed :items="posts">
                <template #item="post">
                    <PostPreview :post="post" />
                </template>
            </Feed>
        </template>
    </article>
</template>

<style scoped lang="scss">
h1 {
    overflow-wrap: anywhere;
}
</style>
