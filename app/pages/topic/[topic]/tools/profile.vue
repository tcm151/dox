<script setup lang="ts">
import type { Topic } from '@@/shared/types';
import { rules } from "@@/shared/utils/Validator"

const hints = useHints()
const session = getSession()
const route = useRoute()

const id = route.params.topic?.toString()

const { data: topic, error, pending, refresh, clear } = await useDatasource<Topic>(`/api/topic/${id}/profile`, { watch: false })

watch([() => session.user.id, () => session.isAuthenticated], async () => {
    clear()
    if (session.isAuthenticated) await refresh()
}, { flush: "post" })

function profileFields(profile: Topic) {
    return {
        description: profile.description ?? "",
        rules: profile.rules ?? "",
        moderation: { ...profile.moderation },
    }
}

const savedFields = shallowRef(topic.value ? profileFields(topic.value) : undefined)
watch(topic, profile => {
    savedFields.value = profile ? profileFields(profile) : undefined
}, { flush: "sync" })
session.trackAccountDraft(() => {
    const profile = topic.value
    const saved = savedFields.value
    if (!profile || !saved) return false
    return (profile.description ?? "") !== saved.description || (profile.rules ?? "") !== saved.rules
        || profile.moderation.maxPostInterval !== saved.moderation.maxPostInterval
        || profile.moderation.priorityReportThreshold !== saved.moderation.priorityReportThreshold
})

watch(error, async (error) => {
    const { status } = readHttpError(error)
    if (status === 401 || status === 403) await navigateTo(`/topic/${id}`)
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
    if (!profile || loading.value) return

    const fields = profileFields(profile)
    const validation = useValidation()
        .match(fields.description, rules.topic.description, "Description")
        .match(fields.rules, rules.topic.rules, "Rules")

    if (!validation.report()) return

    await session.saveAccount(async save => {
        loading.value = true
        try {
            await useApi(`/api/topic/${id}/update`, { headers: save.headers, body: fields })
            if (save.isCurrent() && topic.value === profile) {
                savedFields.value = fields
                hints.addSuccess("Updated topic profile successfully.")
            }
        }
        catch (error: unknown) {
            hints.addError("Failed to update topic profile.", error)
        }
        finally {
            loading.value = false
        }
    })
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
                <ButtonSpinner class="primary" :loading="pending" :disabled="session.accountBusy" @click="refresh()">
                    <i class="fa-solid fa-rotate"></i>
                    <span>Refresh</span>
                </ButtonSpinner>
            </div>
        </header>
        <section v-if="topic && session.isAuthenticated" class="box column g-4 p-5">
            <ProfilePhotoEditor :key="session.user.id" v-model:photo="topic.photo" :endpoint="`/api/topic/${id}/photo`" :linked="topic.id" />
            <MarkdownEditor label="Description" :rows="4" :max-length="rules.topic.description.maxLength" v-model="topic.description" />
            <MarkdownEditor label="Rules" :rows="8" :max-length="rules.topic.rules.maxLength" v-model="topic.rules" />
            <div class="field row">
                <div class="column f-1">
                    <label>Topic Usage Interval (minutes)</label>
                    <span class="tip">A user can use this topic once per interval. Default: 1 minute, 0 disables.</span>
                </div>
                <input class="py-1 px-2" type="number" :min="rules.topic.maxPostInterval.min / 60" :max="rules.topic.maxPostInterval.max / 60" step="0.5" v-model.number="postIntervalMinutes">
            </div>
            <div class="field row">
                <div class="column f-1">
                    <label>Priority Report Threshold</label>
                    <span class="tip">Reports will be given priority for review after this many reports. Default: 5.</span>
                </div>
                <input class="py-1 px-2" type="number" v-bind="rules.topic.priorityReportThreshold.html" v-model.number="topic.moderation.priorityReportThreshold">
            </div>
            <div class="row g-2">
                <ButtonSpinner :loading="loading" :disabled="session.accountBusy" class="success f-2" @click="updateProfile">
                    <i class="fa-solid fa-floppy-disk"></i>
                    Save
                </ButtonSpinner>
                <button class="f-1" :disabled="session.accountBusy" @click="refresh()">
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
