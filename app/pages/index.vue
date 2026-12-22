<script setup lang="ts">
import type { PostPreview, PublicationDetails } from "@@/shared/types/previews"

const settings = useSettings()
const { data: publication, pending, error } = await useDatasource<PublicationDetails | undefined>("/api/publication")
const prompt = computed(() => publication.value?.prompt)
const posts = useFeedDatasource<PostPreview>("/api/publication/posts", {
    query: { sortBy: "new" },
})
const supportingEnd = 3
const highlightsEnd = 8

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
                <NuxtLink v-if="settings.showPublicationFeed" to="/feed" class="button secondary small">
                    <i class="fa-solid fa-list-ul" aria-hidden="true"></i>
                    <span>Feed</span>
                </NuxtLink>
                <AlertBell v-if="!publicationStatus && publication" :target="publication.id" />
            </div>
        </header>
        <StatusBanner v-if="publicationStatus" :status="publicationStatus" class="p-4" />
        <Feed v-else-if="publication" :items="posts">
            <template #items="{ items }">
                <section class="highlights grid g-2">
                    <PublicationCard v-if="items[0]" :post="items[0]" class="lead" />
                    <ul v-if="items.length > 1" class="supporting grid g-2">
                        <li v-for="post in items.slice(1, supportingEnd)" :key="post.id" class="grid">
                            <PublicationCard :post="post" />
                        </li>
                    </ul>
                    <ul v-if="items.length > supportingEnd" class="headlines grid g-2">
                        <li v-for="post in items.slice(supportingEnd, highlightsEnd)" :key="post.id" class="grid">
                            <PublicationCard :post="post" compact />
                        </li>
                    </ul>
                </section>
                <section v-if="prompt?.visible" aria-labelledby="newsletter-heading" class="subscriber-prompt box secondary column inline g-4 p-6 text center">
                    <h2 id="newsletter-heading" class="text break">{{ prompt.heading || "Subscribe to the Newsletter" }}</h2>
                    <p v-if="prompt.message" class="text break">{{ prompt.message }}</p>
                    <p>Email newsletter signup is not available yet.</p>
                    <div class="field g-2">
                        <input type="email" class="f-1 text center" aria-label="Email Address" placeholder="your@email.com" disabled />
                        <button type="button" class="primary" disabled>Subscribe</button>
                    </div>
                </section>
                <section v-if="items.length > highlightsEnd" aria-label="Latest Stories" class="latest column g-3">
                    <ul class="stories grid g-3">
                        <li v-for="post in items.slice(highlightsEnd)" :key="post.id" class="grid">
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
    --content-width: 80rem;
    container: publication / inline-size;

    .masthead {
        overflow-wrap: anywhere;

        h1 {
            font-size: clamp(2rem, 3vw, 3rem);
            line-height: 1.2;
        }
    }

    .highlights {
        grid-template-columns: minmax(0, 1fr);

        .supporting,
        .headlines {
            grid-template-columns: minmax(0, 1fr);
        }

        @container publication (min-width: #{$bp-laptop}) {
            &:has(.supporting) {
                grid-template-columns: minmax(0, 2fr) minmax(0, 1.25fr);
            }

            .headlines {
                grid-column: 1 / -1;
                grid-template-columns: repeat(2, minmax(0, 1fr));
            }
        }

        @container publication (min-width: 72rem) {
            &:has(.headlines) {
                grid-template-columns: minmax(0, 5fr) minmax(0, 2fr) minmax(0, 2fr);
            }

            .headlines {
                grid-column: 3 / -1;
                grid-template-columns: minmax(0, 1fr);
            }
        }
    }

    .stories {
        grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
    }
}

.subscriber-prompt {
    overflow-wrap: anywhere;

    .field {
        width: min(100%, 30rem);

        @container publication (min-width: #{$bp-tablet}) {
            flex-direction: row;
        }

        input {
            min-width: 0;
        }
    }
}
</style>
