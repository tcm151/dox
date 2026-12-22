<script setup lang="ts">
import type { PublicationAnalytics } from "@@/shared/types/requests"

const { publication, publicationStatus, refresh } = useAdminPublication()
const { data: analytics, error, status, refresh: refreshAnalytics } = useAuthenticatedDatasource<PublicationAnalytics>(
    "/api/admin/publication/analytics",
    { immediate: false },
)
const sortBy = ref<Exclude<keyof PublicationAnalytics, "totals">>("latest")
const loading = computed(() => status.value === "pending" || status.value === "idle")
const analyticsStatus = computed(() => {
    if (loading.value) return { message: "Loading publication analytics...", color: "info", role: "status" }
    if (readHttpError(error.value).status === 404) {
        return { message: "Analytics are unavailable because no publication is configured.", color: "info", role: "status" }
    }
    if (error.value || !analytics.value) {
        return { message: "Unable to load publication analytics.", color: "danger", role: "alert" }
    }
})

watch(() => publicationStatus.value ? undefined : publication.value?.id, (id) => {
    if (id) void refreshAnalytics()
}, { immediate: true })
</script>

<template>
    <article class="content-width column g-3 p-4">
        <h1>Analytics</h1>
        <template v-if="publicationStatus">
            <StatusBanner :status="publicationStatus" class="p-3" />
            <button v-if="publicationStatus.role === 'alert'" type="button" class="primary" @click="refresh()">Retry</button>
        </template>
        <section v-else-if="publication" class="publication-analytics box column g-2 p-4" aria-labelledby="publication-analytics-title">
            <header class="row wrap inline between g-2">
                <h2 id="publication-analytics-title">Publication Analytics</h2>
                <ButtonSpinner class="primary" :loading="loading" @click="refreshAnalytics()">
                    <i class="fa-solid fa-rotate" aria-hidden="true"></i>
                    <span>Refresh Analytics</span>
                </ButtonSpinner>
            </header>
            <StatusBanner v-if="analyticsStatus" :status="analyticsStatus" class="p-3" />
            <template v-else-if="analytics">
                <p>Totals include active publication stories only. Lifetime visits are recorded visits, not unique readers. Comments include retained replies and placeholders. Historical traffic by date is not available.</p>
                <ul class="row wrap fill g-2" aria-label="Publication Totals" role="list">
                    <li class="box column g-1 p-2">
                        <strong>Active Stories</strong>
                        <span>{{ analytics.totals.stories.toLocaleString() }}</span>
                    </li>
                    <li class="box column g-1 p-2">
                        <strong>Lifetime Visits</strong>
                        <span>{{ analytics.totals.visits.toLocaleString() }}</span>
                    </li>
                    <li class="box column g-1 p-2">
                        <strong>Retained Comments</strong>
                        <span>{{ analytics.totals.comments.toLocaleString() }}</span>
                    </li>
                </ul>
                <p v-if="analytics.totals.stories === 0" class="box empty-state" role="status">No active publication stories yet.</p>
                <template v-else>
                    <label class="field g-1">
                        <span>Rank Stories By</span>
                        <select v-model="sortBy">
                            <option value="latest">Publish Date</option>
                            <option value="mostVisited">Lifetime Visits</option>
                            <option value="mostDiscussed">Retained Comments</option>
                        </select>
                    </label>
                    <p>Showing up to 10 stories.</p>
                    <ol class="column g-2" aria-label="Ranked Stories" role="list">
                        <li v-for="story in analytics[sortBy]" :key="story.id" class="box column g-1 p-2">
                            <NuxtLink class="story-title text bold" :to="`/post/${extractId(story.id)}`">{{ story.title }}</NuxtLink>
                            <div class="row wrap g-2 text small">
                                <span>Published <time :datetime="story.publishedAt">{{ formatAs("date-medium", story.publishedAt) }}</time></span>
                                <span>Visits: {{ story.visits.toLocaleString() }}</span>
                                <span>Comments: {{ story.comments.toLocaleString() }}</span>
                            </div>
                        </li>
                    </ol>
                </template>
            </template>
        </section>
        <template v-else>
            <p>Create a publication to see its analytics.</p>
            <NuxtLink class="button primary" to="/publication/profile">Go to Profile</NuxtLink>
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
