<script setup lang="ts">
import type { Comment, Gallery, SortType } from "@@/shared/types"
import CommentSection from "../post/components/CommentSection.vue"
import { awardTransferTokens } from "@@/shared/utils/tokenEconomy"
import { useSlowMode } from "@@/app/utils/slow"

const route = useRoute()
const preferences = useFeedPreferences()
const hints = useHints()
const events = useEvents()
const session = getSession()
const slowMode = useSlowMode()
const id = route.params.id?.toString()

await useDatasource(`/api/gallery/${id}/visit`)
const viewSort = useViewSort(preferences.commentSort)
const sortBy = viewSort.sort
const { data: gallery, status, refresh } = await useDatasource<Gallery>(`/api/gallery/${id}`, {
    query: { sortBy },
})

const commentState = slowMode.submissionState(() => gallery.value)

async function refreshGallery(sortType: SortType) {
    if (sortType == sortBy.value) {
        await refresh()
        return
    }
    viewSort.setSort(sortType)
}

const showCommentBox = ref(false)
const showOptions = ref(false)
const comment = ref("")
const submitting = ref(false)

function toggleCommentBox() {
    if (!showCommentBox.value && commentState.value.disabled) return
    showCommentBox.value = !showCommentBox.value
    if (!showCommentBox.value) {
        comment.value = ""
    }
}

async function submitComment(replyTo: Gallery | Comment, content: string) {
    if (submitting.value) return
    if (!session.isAuthenticated) {
        hints.addWarning("You must be logged in to interact with others.")
        return
    }
    if (commentState.value.disabled) {
        if (commentState.value.warning) hints.addWarning(commentState.value.warning)
        return
    }

    submitting.value = true
    try {
        await useApi("/api/comment/add", {
            body: {
                context: gallery.value?.id,
                replyTo: replyTo.id,
                content,
            },
        })
        if (gallery.value) slowMode.recordSubmission(gallery.value.id)
        comment.value = ""
        showCommentBox.value = false
        await refresh()
    }
    catch (error: unknown) {
        hints.addHttpError(error, "Failed to add comment.", [409, 429])
    }
    finally {
        submitting.value = false
    }
}

useSeoMeta({
    ogType: "article",
    title: () => gallery.value?.title || "Gallery",
    ogTitle: () => gallery.value?.title || "Gallery",
    author: () => gallery.value?.user.name || "unknown",
    description: () => gallery.value?.description || gallery.value?.title,
    ogDescription: () => gallery.value?.description || gallery.value?.title,
    ogImage: () => gallery.value?.images[0]?.url ?? "",
})

async function reportGallery() {
    if (!gallery.value) return
    submitReport(gallery.value.id)
}

async function awardGallery() {
    const currentGallery = gallery.value
    if (!currentGallery) return
    if (currentGallery.user.id === session.user.id) {
        hints.addWarning("You can't award your own galleries.")
        return
    }
    if (currentGallery.votes.awards?.includes(session.user.id)) {
        hints.addWarning("You have already awarded this gallery.")
        return
    }
    if (session.user.tokens < awardTransferTokens) {
        hints.addWarning("You don't have enough tokens.")
        return
    }

    events.publish(Trigger.showPopup, {
        title: "Confirm Award",
        message: `Are you sure you want to award this gallery? It will cost ${awardTransferTokens} tokens.`,
        accept: async () => {
            await useApi(`/api/gallery/${extractId(currentGallery.id)}/award`)
            hints.addSuccess("Successfully awarded gallery.")
            await refresh()
        },
    })
}

const editingGallery = ref(false)
const savingGallery = ref(false)
const editedDescription = ref("")

function toggleEditGallery() {
    editingGallery.value = !editingGallery.value
    if (editingGallery.value) editedDescription.value = gallery.value?.description ?? ""
}

async function saveGallery() {
    const currentGallery = gallery.value
    if (!currentGallery || savingGallery.value) return

    savingGallery.value = true
    try {
        await useApi(`/api/gallery/${extractId(currentGallery.id)}/edit`, {
            body: { description: editedDescription.value },
        })
        hints.addSuccess("Gallery updated.")
        editingGallery.value = false
        await refresh()
    }
    catch (error: unknown) {
        hints.addHttpError(error, "Failed to update gallery.")
    }
    finally {
        savingGallery.value = false
    }
}

async function archiveGallery() {
    if (!gallery.value) return
    await useApi(`/api/gallery/${extractId(gallery.value.id)}/archive`)
    hints.addSuccess(gallery.value.status === "archived" ? "Gallery unarchived." : "Gallery archived.")
    await refresh()
}

async function pinGallery() {
    if (!gallery.value) return
    await useApi(`/api/gallery/${extractId(gallery.value.id)}/pin`)
    hints.addSuccess("This gallery has been pinned.")
}

function deleteGallery() {
    if (!gallery.value) return
    const galleryId = extractId(gallery.value.id)

    events.publish(Trigger.showPopup, {
        title: "Confirm Deletion",
        message: "Are you sure you want to delete your gallery?",
        accept: async () => {
            await useApi(`/api/gallery/${galleryId}/delete`)
            hints.addSuccess("Successfully deleted gallery.")
            return navigateTo("/feed")
        },
    })
}

function copyLink() {
    navigator.clipboard.writeText(window.location.href)
    hints.addSuccess("Copied gallery URL")
}
</script>

<template>
    <article v-if="gallery" class="column inline g-2 p-2">
        <section class="gallery box column g-2 p-4" aria-labelledby="gallery-title">
            <ContentMetadata class="header" :content="gallery" />
            <h1 id="gallery-title" class="title mt-2">{{ gallery.title }}</h1>
            <ContentVisibility class="column f-1" :tags="gallery.tags" direct>
                <section class="mosaic grid" :class="{
                    single: gallery.images.length === 1,
                    pair: gallery.images.length === 2,
                    trio: gallery.images.length === 3,
                }">
                    <figure v-for="(image, index) in gallery.images" :key="image.id" class="tile m-0">
                        <img
                            class="br-small"
                            :src="image.url"
                            :alt="image.description ?? ''"
                            :loading="index === 0 ? 'eager' : 'lazy'"
                            decoding="async"
                        >
                    </figure>
                </section>
                <Markdown v-if="!editingGallery && gallery.description" compact class="content" :content="gallery.description" />
            </ContentVisibility>
            <MarkdownEditor v-if="editingGallery" :rows="5" v-model="editedDescription" />
            <footer class="actions">
                <div class="column g-2">
                    <div v-if="!editingGallery" class="interactions row wrap g-1">
                        <button class="comment f-1" :disabled="commentState.disabled" @click="toggleCommentBox">
                            <i class="fa-solid fa-comment"></i>
                            <span>Comment</span>
                        </button>
                        <button class="share f-1" @click="copyLink">
                            <i class="fa-solid fa-copy"></i>
                            <span>Share</span>
                        </button>
                        <ClientOnly>
                            <button v-if="session.isAuthenticated" class="options" title="Options" aria-label="Options" @click="showOptions = !showOptions">
                                <i class="fa-solid fa-ellipsis" aria-hidden="true"></i>
                            </button>
                            <OverlayTransition>
                                <ExtraOptions
                                    v-if="showOptions"
                                    :target="gallery"
                                    @updated="refresh"
                                    @edit="toggleEditGallery"
                                    @award="awardGallery"
                                    @report="reportGallery"
                                    @delete="deleteGallery"
                                    @archive="archiveGallery"
                                    @pin="pinGallery"
                                    @close="showOptions = false"
                                />
                            </OverlayTransition>
                        </ClientOnly>
                    </div>
                    <div v-if="editingGallery" class="row g-1">
                        <ButtonSpinner class="success f-1" :loading="savingGallery" @click="saveGallery">
                            <i class="fa-solid fa-floppy-disk"></i>
                            <span>Save</span>
                        </ButtonSpinner>
                        <button class="danger" @click="editingGallery = false">
                            <i class="fa-solid fa-ban"></i>
                            <span>Cancel</span>
                        </button>
                    </div>
                    <p v-if="!showCommentBox && commentState.warning" class="warning br-small px-3 py-2" role="status">{{ commentState.warning }}</p>
                    <CollapseTransition>
                        <div v-if="showCommentBox" class="column g-2">
                            <MarkdownEditor :rows="5" v-model="comment" />
                            <p v-if="commentState.warning" class="warning" role="status">{{ commentState.warning }}</p>
                            <div class="row g-2">
                                <ButtonSpinner class="success f-1" :loading="submitting" :disabled="commentState.disabled" @click="submitComment(gallery, comment)">
                                    <i class="fa-solid fa-comment"></i>
                                    <span>Submit</span>
                                </ButtonSpinner>
                                <button class="danger" @click="toggleCommentBox">
                                    <i class="fa-solid fa-ban"></i>
                                    <span>Cancel</span>
                                </button>
                            </div>
                        </div>
                    </CollapseTransition>
                </div>
            </footer>
        </section>
        <CommentSection class="content-width" :target="gallery" :sort-type="sortBy" :loading="status" @refresh="refreshGallery" />
</article>
    <article v-else class="content-width column p-4">
        <footer class="box text center p-4">
            There is nothing here.
        </footer>
    </article>
</template>

<style scoped lang="scss">
article {
    @include fit-width(120rem, 0.5rem);
}
.gallery {
    flex: 1 0 calc(100vh - 40px - 1rem);
    width: 100%;

    .title {
        overflow-wrap: anywhere;
    }

    .mosaic {
        flex: 0 0 auto;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        grid-auto-flow: dense;
        gap: 2px;

        &:not(.single, .pair, .trio) {
            .tile {
                grid-column: span 2;
            }

            .tile:nth-child(6n + 2),
            .tile:nth-child(6n + 3) {
                grid-column: span 1;
            }
        }

        &.single {
            grid-template-columns: minmax(0, 1fr);

            .tile img {
                max-height: none;
            }
        }

        &.pair {
            .tile {
                grid-column: span 2;
            }
        }

        &.trio {
            .tile {
                grid-column: span 2;
            }
        }
    }

    .tile {
        min-width: 0;
        align-self: start;
        background-color: var(--secondary-1);

        img {
            display: block;
            width: 100%;
            height: auto;
            max-height: min(80vh, 48rem);
            object-fit: contain;
        }
    }

    @media (max-width: $bp-tablet) {
        .mosaic {
            grid-template-columns: repeat(2, minmax(0, 1fr));

            &:not(.single, .pair, .trio) {
                .tile {
                    grid-column: span 1;
                }

                .tile:nth-child(6n + 1) {
                    grid-column: span 2;
                }

                .tile:nth-child(6n + 4) {
                    grid-column: span 2;
                }
            }

            &.pair {
                .tile {
                    grid-column: span 1;
                }
            }

            &.trio {
                .tile:first-child {
                    grid-column: span 2;
                }

                .tile:not(:first-child) {
                    grid-column: span 1;
                }
            }
        }
    }
}
</style>