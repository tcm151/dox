<script setup lang="ts">
import type { PublicationAnalytics } from "@@/shared/types/requests"

const publication = await useAuthenticatedDatasource<Publication>("/api/admin/publication")
const analytics = await useAuthenticatedDatasource<PublicationAnalytics>("/api/admin/publication/analytics")

const sortBy = ref<Exclude<keyof PublicationAnalytics, "totals">>("latest")
const loading = computed(() => publication.status.value === "pending" || publication.status.value === "idle")
</script>

<template>
    <article class="content-width column g-3 p-4">
        <header class="row wrap inline between g-2">
            <h1>Analytics</h1>
            <ButtonSpinner class="primary" :loading="publication.status.value === 'pending'" @click="analytics.refresh()">
                <i class="fa-solid fa-rotate" aria-hidden="true"></i>
                <span>Refresh</span>
            </ButtonSpinner>
        </header>
        <template v-if="publication.data && analytics.data.value">
            <section  class="publication-analytics box column g-2 p-4" aria-labelledby="publication-analytics-title">
                    <ul class="row wrap fill g-2 text center" aria-label="Publication Totals" role="list">
                        <li class="box column g-1 p-2">
                            <strong>Active Stories</strong>
                            <span>{{ analytics.data.value.totals.stories }}</span>
                        </li>
                        <li class="box column g-1 p-2">
                            <strong>Lifetime Visits</strong>
                            <span>{{ analytics.data.value.totals.visits }}</span>
                        </li>
                        <li class="box column g-1 p-2">
                            <strong>Comments</strong>
                            <span>{{ analytics.data.value.totals.comments }}</span>
                        </li>
                    </ul>
            </section>
            <section class="publication-stories box p-4">
                <p v-if="analytics.data.value.totals.stories === 0" class="box empty-state" role="status">
                    No active publication stories yet.
                </p>
                <template v-else>
                    <label class="field g-1">
                        <span>Order By</span>
                        <select v-model="sortBy">
                            <option value="latest">Date</option>
                            <option value="mostVisited">Visits</option>
                            <option value="mostDiscussed">Comments</option>
                        </select>
                    </label>
                    <!-- TODO show full PostPreview for each story -->
                    <ol class="column g-2" aria-label="Ranked Stories" role="list">
                        <li v-for="story in analytics.data.value[sortBy]" :key="story.id" class="box column g-1 p-2">
                            <NuxtLink class="story-title text bold" :to="`/post/${extractId(story.id)}`">
                                {{ story.title }}
                            </NuxtLink>
                            <div class="row wrap g-1">
                                <Tag class="secondary" icon="fa-stopwatch" :label="formatAs('date-medium', story.publishedAt)" />
                                <Tag class="secondary" icon="fa-chart-simple" :label="story.visits" />
                                <Tag class="secondary" icon="fa-comment" :label="story.comments" />
                            </div>
                        </li>
                    </ol>
                </template>
            </section>
        </template>
        <template v-else>
            <p>Create a publication to see its analytics.</p>
            <NuxtLink class="button primary" to="/publication/profile">
                Create Publication
            </NuxtLink>
        </template>
    </article>
</template>

<style scoped lang="scss">
.publication-analytics {
    .story-title {
        overflow-wrap: anywhere;
    }
}
</style>
