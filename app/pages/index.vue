<script setup lang="ts">
import type { Publication } from "@@/shared/types"
import type { PostPreview } from "@@/shared/types/previews"

const settings = useSettings()
const { data: publication, pending, error } = await useDatasource<Pick<Publication, "id" | "name" | "description"> | undefined>("/api/publication")
const posts = useFeedDatasource<PostPreview>("/api/publication/posts", {
    query: { sortBy: "new" },
})
const supportingEnd = 4
const highlightsEnd = 7

const publicationStatus = computed(() => {
    if (pending.value) return { message: "Loading publication...", color: "info", role: "status" }
    if (error.value) return { message: "Unable to load the publication.", color: "danger", role: "alert" }
    if (!publication.value) return { message: "The publication has not been set up yet.", color: "info", role: "status" }
})
</script>

<template>
    <article class="publication-home content-width column g-4 p-4">
        <header class="masthead column inline g-2 py-4 text center">
            <template v-if="!publicationStatus && publication">
                <h1 class="text break">{{ publication.name }}</h1>
                <Markdown v-if="publication.description" class="content" :content="publication.description" />
            </template>
            <div v-if="settings.showPublicationFeed || publication" class="row wrap inline center g-2">
                <NuxtLink v-if="settings.showPublicationFeed" to="/feed" class="button secondary">Classic Feed</NuxtLink>
                <AlertBell v-if="!publicationStatus && publication" :target="publication.id" />
            </div>
        </header>
        <StatusBanner v-if="publicationStatus" :status="publicationStatus" class="p-4" />
        <Feed v-else-if="publication" :items="posts">
            <template #items="{ items }">
                <section aria-labelledby="publication-highlights" class="column g-2">
                    <h2 id="publication-highlights">Highlights</h2>
                    <div class="highlights grid g-3">
                        <PublicationCard v-if="items[0]" :post="items[0]" class="lead" />
                        <ul v-if="items.length > 1" class="supporting column g-2">
                            <li v-for="post in items.slice(1, supportingEnd)" :key="post.id">
                                <PublicationCard :post="post" />
                            </li>
                        </ul>
                        <ul v-if="items.length > supportingEnd" class="headlines grid g-2">
                            <li v-for="post in items.slice(supportingEnd, highlightsEnd)" :key="post.id">
                                <PublicationCard :post="post" compact />
                            </li>
                        </ul>
                    </div>
                </section>
                <section v-if="items.length > highlightsEnd" aria-labelledby="latest-stories" class="latest column g-3 mt-3 pt-4">
                    <h2 id="latest-stories">Latest Stories</h2>
                    <ul class="stories grid g-3">
                        <li v-for="post in items.slice(highlightsEnd)" :key="post.id">
                            <PublicationCard :post="post" />
                        </li>
                    </ul>
                </section>
            </template>
        </Feed>
    </article>
</template>

<style scoped lang="scss">
.publication-home {
    --content-width: 75rem;

    .masthead {
        border-block: 1px solid var(--light-2);

        h1 {
            font-family: Georgia, serif;
            font-size: clamp(2.25rem, 7vw, 4.5rem);
            line-height: 1.05;
        }
    }

    .highlights {
        grid-template-columns: minmax(0, 1fr);
        align-items: start;

        @media (min-width: $bp-tablet) {
            &:has(.supporting) {
                grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
            }

            .headlines {
                grid-column: 1 / -1;
                grid-template-columns: repeat(3, minmax(0, 1fr));
            }
        }

        @media (min-width: $bp-desktop) {
            &:has(.headlines) {
                grid-template-columns: minmax(0, 2fr) repeat(2, minmax(0, 1fr));
            }

            .headlines {
                grid-column: auto;
                grid-template-columns: minmax(0, 1fr);
            }
        }
    }

    .headlines > li,
    .supporting > li {
        min-width: 0;
    }

    .latest {
        border-top: 1px solid var(--light-2);
    }

    .stories {
        grid-template-columns: minmax(0, 1fr);
        align-items: start;

        @media (min-width: $bp-mobile-wide) {
            grid-template-columns: repeat(2, minmax(0, 1fr));
        }

        @media (min-width: $bp-laptop) {
            grid-template-columns: repeat(3, minmax(0, 1fr));
        }

        @media (min-width: $bp-desktop) {
            grid-template-columns: repeat(4, minmax(0, 1fr));
        }
    }
}
</style>
