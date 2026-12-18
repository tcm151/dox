<script setup lang="ts">
import type { Topic } from '@@/shared/types';

const hints = useHints()
const route = useRoute()

const id = route.params.topic?.toString()

const { data: topic, error, pending, refresh } = await useDatasource<Topic>(`/api/topic/${id}/profile`)

watch(error, async (error) => {
    if (readHttpError(error).status === 403) await navigateTo(`/topic/${id}`)
}, { immediate: true })

const postIntervalMinutes = computed({
    get: () => (topic.value?.moderation.maxPostInterval ?? 0) / 60,
    set: (minutes: number) => {
        const profile = topic.value
        if (!profile) return

        profile.moderation.maxPostInterval = Math.round(minutes * 60)
    },
})

const loading = ref<boolean>(false)
async function updateProfile() {
    const profile = topic.value
    if (!profile) return

    try {
        loading.value = true
        await useApi(`/api/topic/${id}/update`, {
            body: {
                description: profile.description ?? "",
                moderation: profile.moderation,
                rules: profile.rules ?? "",
            }
        })
        hints.addSuccess("Updated topic profile successfully.")
    }
    catch (error: unknown) {
        hints.addError("Failed to update topic profile.", error)
    }
    finally {
        loading.value = false
    }
}

</script>

<template>
    <article class="content-width column g-2 m-4">
        <header class="row wrap inline between g-2">
            <h1>{{ id }}</h1>
            <div class="row g-2">
                <!-- TODO(0084) implement topic rename requests with legacy URL compatibility. -->
                <button @click="">
                    <i class="fa-solid fa-signature"></i>
                    Request Rename
                </button>
                <ButtonSpinner class="primary" :loading="pending" @click="refresh()">
                    <i class="fa-solid fa-rotate"></i>
                    <span>Refresh</span>
                </ButtonSpinner>
            </div>
        </header>
        <section v-if="topic" class="box column g-4 p-5">
            <ProfilePhotoEditor v-model:photo="topic.photo" :endpoint="`/api/topic/${id}/photo`" />
            <MarkdownEditor label="Description" :rows="4" v-model="topic.description" />
            <MarkdownEditor label="Rules" :rows="8" v-model="topic.rules" />
            <div class="field row">
                <div class="column f-1">
                    <label>Topic Usage Interval (minutes)</label>
                    <span class="tip">A user can use this topic once per interval. Default: 1 minute, 0 disables.</span>
                </div>
                <input class="py-1 px-2" type="number" min="0" max="60" step="0.5" v-model.number="postIntervalMinutes">
            </div>
            <div class="field row">
                <div class="column f-1">
                    <label>Priority Report Threshold</label>
                    <span class="tip">Reports will be given priority for review after this many reports. Default: 5.</span>
                </div>
                <input class="py-1 px-2" type="number" min="1" max="100" step="1" v-model.number="topic.moderation.priorityReportThreshold">
            </div>
            <div class="row g-2">
                <ButtonSpinner :loading="loading" class="success f-2" @click="updateProfile">
                    <i class="fa-solid fa-floppy-disk"></i>
                    Save
                </ButtonSpinner>
                <button class="f-1" @click="refresh()">
                    <i class="fa-solid fa-refresh"></i>
                    Cancel
                </button>
            </div>
        </section>
    </article>
</template>

<style scoped lang="scss">
.field input[type=number] {
    width: 6rem;
}
</style>
