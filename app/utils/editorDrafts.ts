import type { ComputedRef, Ref, ShallowRef, UnwrapNestedRefs } from "vue"
import type { Audio, Draft, DraftType, Image } from "@@/shared/types"
import type { CreateDraftRequest } from "@@/shared/types/requests"
import { optionalRule, rules } from "@@/shared/utils/Validator"
import { extractId } from "@@/shared/utils/records"

type DraftOverrides = Partial<Omit<CreateDraftRequest, "type">>
type TopicManager = ReturnType<typeof useTopicManager>
type ImageUploader = ReturnType<typeof useImageUploader>
type DraftControllerRefs = {
    saved: ShallowRef<Draft | undefined>
    tracked: ComputedRef<boolean>
    saving: Ref<boolean>
    load: () => Promise<Draft | undefined>
    save: (overrides?: DraftOverrides) => Promise<Draft | undefined>
    complete: () => Promise<void>
}

type DraftControls = {
    saved: Draft | undefined
    tracked: boolean
    saving: boolean
    load: () => Promise<Draft | undefined>
    save: (overrides?: DraftOverrides) => Promise<Draft | undefined>
    complete: () => Promise<void>
}

type PostDraft = DraftControls & {
    type: "post"
    title: string
    content: string
    tags: Draft["tags"]
    replyTo?: string
    requiredTier?: string
    publicExcerpt?: string
    previewImage?: string
    topics: TopicManager
    images: ImageUploader
}

type LinkDraft = DraftControls & {
    type: "link"
    title: string
    description: string
    url: string
    tags: Draft["tags"]
    topics: TopicManager
}

type ThreadDraft = DraftControls & {
    type: "thread"
    content: string
    tags: Draft["tags"]
    quote?: string
    topics: TopicManager
    images: ImageUploader
}

type GalleryDraft = DraftControls & {
    type: "gallery"
    title: string
    description: string
    tags: Draft["tags"]
    topics: TopicManager
    images: ImageUploader
}

type RecordingDraft = DraftControls & {
    type: "recording"
    title: string
    description: string
    tags: Draft["tags"]
    topics: TopicManager
    audio: Audio | null
}

function useDraftController<T extends object>(state: T, type: DraftType, restore: (draft: Draft) => Promise<void>, createRequest: () => CreateDraftRequest): UnwrapNestedRefs<T & DraftControllerRefs> {
    const route = useRoute()
    const hints = useHints()
    const saved = shallowRef<Draft>()
    const tracked = computed(() => Boolean(saved.value))
    const saving = ref(false)
    let saveInProgress: Promise<Draft | undefined> | undefined

    async function load(): Promise<Draft | undefined> {
        const id = route.query.draft
        if (typeof id !== "string" || !id) return

        try {
            const draft = await useApi<Draft>(`/api/profile/drafts/${id}`)
            if (draft.type !== type) {
                hints.addWarning("This draft belongs to another editor.")
                await navigateTo("/editor/drafts")
                return
            }

            await restore(draft)
            saved.value = draft
            return draft
        }
        catch (error) {
            hints.addError("Unable to load this draft.", error)
            await navigateTo("/editor/drafts")
        }
    }

    function save(overrides: DraftOverrides = {}): Promise<Draft | undefined> {
        if (saveInProgress) return saveInProgress
        const operation = (async () => {
            try {
                const input = { ...createRequest(), ...overrides }
                const validation = useValidation()
                    .match(input.title, optionalRule(rules.draft.title), "Title")
                    .match(input.url, optionalRule(rules.draft.url), "URL")
                    .match(input.description, optionalRule(rules.draft.description), "Description")

                if (!validation.report()) return

                saving.value = true
                const existing = saved.value
                const result = existing
                    ? await useApi<Draft>(`/api/profile/drafts/${extractId(existing.id)}/update`, { body: input })
                    : await useApi<Draft>("/api/profile/drafts/add", { body: input })

                saved.value = result
                if (!existing) {
                    const id = extractId(result.id)
                    if (!id) throw new Error("The saved draft did not return a valid ID.")
                    await useRouter().replace({ query: { ...route.query, draft: id } })
                }
                hints.addSuccess(existing ? "Draft updated." : "Draft saved.")
                return result
            }
            catch (error) {
                hints.addError("Unable to save this draft.", error)
            }
            finally {
                saving.value = false
            }
        })()
        saveInProgress = operation
        return operation.finally(() => {
            saveInProgress = undefined
        })
    }

    async function complete(): Promise<void> {
        if (saveInProgress) await saveInProgress
        const existing = saved.value
        if (!existing) return

        try {
            const id = extractId(existing.id)
            if (!id) throw new Error("The saved draft did not return a valid ID.")
            await useApi<boolean>(`/api/profile/drafts/${id}/delete`)
            saved.value = undefined
        }
        catch (error) {
            hints.addError("Published successfully, but the saved draft could not be removed.", error)
        }
    }

    onKeyStroke(["s", "S"], async (event) => {
        if (event.metaKey || event.ctrlKey) {
            event.preventDefault()
            await save()
        }
    })

    return reactive(Object.assign(state, { saved, tracked, saving, load, save, complete }))
}

async function restoreDraftImages(imageIds: string[]): Promise<Image[]> {
    return await Promise.all(imageIds.map(async (imageId) => {
        const id = extractId(imageId)
        if (!id) throw new Error("A draft contains an invalid image reference.")
        return await useApi<Image>(`/api/image/${id}`)
    }))
}

function createPostDraft(): PostDraft {
    const state = reactive({
        type: "post" as const,
        title: "",
        content: "",
        tags: [] as Draft["tags"],
        replyTo: undefined as string | undefined,
        requiredTier: undefined as string | undefined,
        publicExcerpt: undefined as string | undefined,
        previewImage: undefined as string | undefined,
        topics: useTopicManager(),
        images: useImageUploader({ storageKey: "editorImages:post" }),
    })

    return useDraftController(state, "post", async (draft) => {
        state.title = draft.title ?? ""
        state.content = draft.content ?? ""
        state.tags = draft.tags
        state.replyTo = draft.replyTo
        state.requiredTier = draft.requiredTier
        state.publicExcerpt = draft.publicExcerpt
        state.topics.set(draft.topics)
        state.images.uploaded = await restoreDraftImages(draft.images)
        state.previewImage = draft.previewImage ?? undefined
    }, () => ({
        type: "post",
        title: state.title,
        content: state.content,
        tags: state.tags,
        replyTo: state.replyTo,
        requiredTier: state.requiredTier,
        publicExcerpt: state.publicExcerpt,
        previewImage: state.previewImage,
        topics: state.topics.items,
        images: state.images.uploaded.map(image => image.id),
    }))
}

function createLinkDraft(): LinkDraft {
    const state = reactive({
        type: "link" as const,
        title: "",
        description: "",
        url: "",
        tags: [] as Draft["tags"],
        topics: useTopicManager(),
    })

    return useDraftController(state, "link", async (draft) => {
        state.title = draft.title ?? ""
        state.description = draft.description ?? ""
        state.url = draft.url ?? ""
        state.tags = draft.tags
        state.topics.set(draft.topics)
    }, () => ({
        type: "link",
        title: state.title || undefined,
        description: state.description,
        url: state.url,
        tags: state.tags,
        topics: state.topics.items,
    }))
}

function createThreadDraft(): ThreadDraft {
    const route = useRoute()
    const state = reactive({
        type: "thread" as const,
        content: "",
        tags: [] as Draft["tags"],
        quote: undefined as string | undefined,
        topics: useTopicManager(),
        images: useImageUploader({ storageKey: "editorImages:thread" }),
    })

    return useDraftController(state, "thread", async (draft) => {
        state.content = draft.content ?? ""
        state.tags = draft.tags
        state.quote = draft.quote
        state.topics.set(draft.topics)
        state.images.uploaded = await restoreDraftImages(draft.images)
    }, () => ({
        type: "thread",
        content: state.content,
        tags: state.tags,
        topics: state.topics.items,
        images: state.images.uploaded.map(image => image.id),
        quote: state.quote
            ?? (typeof route.query.quoteTo === "string" ? `thread:${route.query.quoteTo}` : undefined),
    }))
}

function createGalleryDraft(): GalleryDraft {
    const state = reactive({
        type: "gallery" as const,
        title: "",
        description: "",
        tags: [] as Draft["tags"],
        topics: useTopicManager(),
        images: useImageUploader({ storageKey: "editorImages:gallery" }),
    })

    return useDraftController(state, "gallery", async (draft) => {
        state.title = draft.title ?? ""
        state.description = draft.description ?? ""
        state.tags = draft.tags
        state.topics.set(draft.topics)
        state.images.uploaded = await restoreDraftImages(draft.images)
    }, () => ({
        type: "gallery",
        title: state.title || undefined,
        description: state.description,
        tags: state.tags,
        topics: state.topics.items,
        images: state.images.uploaded.map(image => image.id),
    }))
}

function createRecordingDraft(): RecordingDraft {
    const state = reactive({
        type: "recording" as const,
        title: "",
        description: "",
        tags: [] as Draft["tags"],
        topics: useTopicManager(),
        audio: useSessionStorage<Audio | null>("uploadedAudio", null),
    })

    return useDraftController(state, "recording", async (draft) => {
        state.title = draft.title ?? ""
        state.description = draft.description ?? ""
        state.tags = draft.tags
        state.topics.set(draft.topics)
        state.audio = draft.media
            ? await useApi<Audio>(`/api/audio/${extractId(draft.media)}`)
            : null
    }, () => ({
        type: "recording",
        title: state.title || undefined,
        description: state.description,
        tags: state.tags,
        topics: state.topics.items,
        media: state.audio?.id,
    }))
}

export function useDrafts(type: "post"): PostDraft
export function useDrafts(type: "link"): LinkDraft
export function useDrafts(type: "thread"): ThreadDraft
export function useDrafts(type: "gallery"): GalleryDraft
export function useDrafts(type: "recording"): RecordingDraft
export function useDrafts(type: DraftType): PostDraft | LinkDraft | ThreadDraft | GalleryDraft | RecordingDraft
export function useDrafts(type: DraftType) {
    switch (type) {
        case "post": return createPostDraft()
        case "link": return createLinkDraft()
        case "thread": return createThreadDraft()
        case "gallery": return createGalleryDraft()
        case "recording": return createRecordingDraft()
    }
}
