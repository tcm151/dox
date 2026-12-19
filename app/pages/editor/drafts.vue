<script setup lang="ts">
import type { Draft } from "@@/shared/types"

const hints = useHints()
const { data: drafts, pending, error, refresh } = await useAuthenticatedDatasource<Draft[]>("/api/profile/drafts")
const editorPathByDraftType: Record<Draft["type"], string> = {
    post: "post",
    link: "link",
    thread: "thread",
    gallery: "image",
    recording: "recording",
}
const labels: Record<Draft["type"], string> = {
    post: "Post",
    link: "Link",
    thread: "Thread",
    gallery: "Gallery",
    recording: "Recording",
}
const status = computed(() => {
    if (pending.value) return { message: "Loading drafts...", color: "info", role: "status" }
    if (error.value) return { message: "Unable to load drafts.", color: "danger", role: "alert" }
    if (!drafts.value?.length) return { message: "You have no drafts.", color: "empty-state", role: "status" }
})

function resume(draft: Draft) {
    const id = extractId(draft.id)
    if (!id) {
        hints.addError("Unable to resume this draft.", new Error("The draft did not have a valid ID."))
        return
    }

    return navigateTo({
        path: `/editor/${editorPathByDraftType[draft.type]}`,
        query: { draft: id },
    })
}

async function deleteDraft(draft: Draft) {
    try {
        await useApi<boolean>(`/api/profile/drafts/${extractId(draft.id)}/delete`)
        await refresh()
    }
    catch (error) {
        hints.addError("Unable to delete this draft.", error)
    }
}
</script>

<template>
    <article class="content-width column g-2 p-4">
        <header class="row wrap inline between g-2">
            <h1>Drafts</h1>
            <ButtonSpinner class="primary" :loading="pending" @click="refresh()">
                <i class="fa-solid fa-rotate" aria-hidden="true"></i>
                <span>Refresh</span>
            </ButtonSpinner>
        </header>
        <StatusBanner v-if="status" :status="status" class="p-3" />
        <ul v-else class="column g-3" aria-label="Drafts">
            <li v-for="draft in drafts" :key="draft.id" class="box row wrap inline between g-2 p-3">
                <div class="draft-summary column g-2 f-1">
                    <div class="row inline between g-1">
                        <h2 class="title text truncate">
                            {{ draft.title || draft.description || draft.content || 'Untitled draft' }}
                        </h2>
                        <div class="draft-actions row g-2">
                            <button class="small secondary" type="button" @click="resume(draft)">
                                <i class="fa-solid fa-pen" aria-hidden="true"></i>
                                <span>Edit</span>
                            </button>
                            <button class="small danger" type="button" :aria-label="`Delete ${labels[draft.type]} Draft`" @click="deleteDraft(draft)">
                                <i class="fa-solid fa-trash-can" aria-hidden="true"></i>
                                <span>Delete</span>
                            </button>
                        </div>
                    </div>
                    <div class="row wrap g-1">
                        <Tag type="secondary" width="8rem" :label="labels[draft.type]" />
                        <Tag type="info" class="f-1" v-for="topic in draft.topics" :key="topic" :label="extractId(topic)" />
                        <DurationTag :time="draft.time" />
                    </div>
                </div>
            </li>
        </ul>
    </article>
</template>

<style scoped lang="scss">
.draft-summary {
    min-width: 0;
}

.draft-actions {
    flex-shrink: 0;
}
</style>
