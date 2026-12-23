<script setup lang="ts">
import type { PublicationAnalytics } from "@@/shared/types/requests"

const { data: analytics, status: analyticsStatus, error, refresh } = await useAuthenticatedDatasource<PublicationAnalytics>("/api/admin/publication/analytics")

const sortBy = ref<Exclude<keyof PublicationAnalytics, "totals">>("latest")
const loading = computed(() => analyticsStatus.value === "pending" || analyticsStatus.value === "idle")
const status = computed(() => {
    if (loading.value) return { message: "Loading publication analytics...", color: "info", role: "status" }
    if (error.value || !analytics.value) {
        return { message: "Unable to load publication analytics.", color: "danger", role: "alert" }
    }
})
</script>

<template>
    <article class="content-width column g-3 p-4">
        <header class="row wrap inline between g-2">
            <h1>Analytics</h1>
            <ButtonSpinner class="primary" type="button" :loading="loading" @click="refresh()">
                <i class="fa-solid fa-rotate" aria-hidden="true"></i>
                <span>Refresh</span>
            </ButtonSpinner>
        </header>
        <StatusBanner v-if="status" :status="status" class="p-3" />
        <template v-else-if="analytics">
            <section class="box row wrap fill g-2 p-4">
                <ul class="row wrap fill g-2 text center" aria-label="Publication Totals" role="list">
                    <li class="column g-1 p-2">
                        <strong>Total Stories</strong>
                        <span>{{ analytics.totals.stories.total }}</span>
                    </li>
                    <li class="column g-1 p-2">
                        <strong>Last 30 Days</strong>
                        <span>{{ analytics.totals.stories.recent }}</span>
                    </li>
                    <!-- <li class="column g-1 p-2">
                        <strong>Public</strong>
                        <span>{{ analytics.totals.stories.total - analytics.totals.stories.members }}</span>
                    </li>
                    <li class="column g-1 p-2">
                        <strong>Members Only</strong>
                        <span>{{ analytics.totals.stories.members }}</span>
                    </li> -->
                </ul>
                <ul class="row wrap fill g-2 text center" aria-label="Publication Totals" role="list">
                    <li class="column g-1 p-2">
                        <strong>Lifetime Visits</strong>
                        <span>{{ analytics.totals.visits }}</span>
                    </li>
                    <li class="column g-1 p-2">
                        <strong>Comments</strong>
                        <span>{{ analytics.totals.comments }}</span>
                    </li>
                    <li class="column g-1 p-2">
                        <strong>Followers</strong>
                        <span>{{ analytics.totals.followers }}</span>
                    </li>
                </ul>
            </section>
            <section class="publication-stories box p-4">
                <p v-if="analytics.totals.stories.total === 0" class="box empty-state" role="status">
                    No active publication stories yet.
                </p>
                <template v-else>
                    <label class="field g-1">
                        <!-- <span>Order By</span> -->
                        <select v-model="sortBy">
                            <option value="latest">Recent</option>
                            <option value="mostVisited">Most Visits</option>
                            <option value="mostDiscussed">Most Comments</option>
                        </select>
                    </label>
                    <!-- TODO show full PostPreview for each story -->
                    <ol class="column g-2" aria-label="Ranked Stories" role="list">
                        <li v-for="story in analytics[sortBy]" :key="story.id" class="box column g-1 p-2">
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
    </article>
</template>

<style scoped lang="scss">
.publication-stories {
    .story-title {
        overflow-wrap: anywhere;
    }
}
</style>
