<script setup lang="ts">
import type { Feed } from "@@/shared/types"

const props = defineProps<{
    feed: Feed
}>()

const emit = defineEmits<{
    (event: "refresh"): void
}>()

const hints = useHints()
const route = useRoute()
const events = useEvents()
const session = getSession()

const loading = ref(false)
const showOptions = ref(false)

const feedId = computed(() => extractId(props.feed.id))
const onFeedPage = computed(() => route.path === `/feeds/${feedId.value}`)
const isAuthor = computed(() => session.isAuthenticated && props.feed.author.id === session.user.id)
const isFollowing = computed(() => session.isAuthenticated && props.feed.followers.includes(session.user.id))

function viewFeed() {
    showOptions.value = false
    return navigateTo(`/feeds/${feedId.value}`)
}

function editFeed() {
    showOptions.value = false
    return navigateTo({ path: "/feeds/builder", query: { id: feedId.value } })
}

function deleteFeed() {
    showOptions.value = false
    const id = feedId.value
    const name = props.feed.name
    events.publish(Trigger.showPopup, {
        title: "Confirm Deletion",
        message: `Are you sure you want to delete "${name}"?`,
        accept: async () => {
            loading.value = true
            try {
                await useApi(`/api/feed/${id}/delete`)
                hints.addSuccess(`Deleted "${name}".`)
                emit("refresh")
            }
            catch (error: unknown) {
                hints.addHttpError(error, "Unable to delete saved feed.")
            }
            finally {
                loading.value = false
            }
        },
    })
}

async function toggleFollow() {
    if (!session.isAuthenticated || loading.value) return

    loading.value = true
    try {
        const action = isFollowing.value ? "unfollow" : "follow"
        await useApi(`/api/feed/${feedId.value}/${action}`)
        hints.addSuccess(`${isFollowing.value ? "Unfollowed" : "Followed"} "${props.feed.name}".`)
        emit("refresh")
    }
    catch (error: unknown) {
        hints.addHttpError(error, `Unable to ${isFollowing.value ? "unfollow" : "follow"} feed.`)
    }
    finally {
        loading.value = false
    }
}

function loginToFollow() {
    showOptions.value = false
    events.publish(Trigger.toggleLogin)
}
</script>

<template>
    <div class="row wrap g-2">
        <button type="button" class="small" title="Actions" aria-label="Actions" :disabled="loading" @click="showOptions = true">
            <i class="fa-solid fa-ellipsis"></i>
        </button>
    </div>
    <ClientOnly>
        <OverlayTransition>
            <Window v-if="showOptions" title="Options" icon="fa-list-ul" width="24rem" @close="showOptions = false">
                <section class="column g-2">
                    <button v-if="!onFeedPage" type="button" :disabled="loading" @click="viewFeed">
                        <i class="fa-solid fa-eye" aria-hidden="true"></i>
                        <span>View</span>
                    </button>
                    <button v-if="isAuthor" type="button" :disabled="loading" @click="editFeed">
                        <i class="fa-solid fa-edit" aria-hidden="true"></i>
                        <span>Edit</span>
                    </button>
                    <button v-if="isAuthor" type="button" :disabled="loading" @click="deleteFeed">
                        <i class="fa-solid fa-trash-can" aria-hidden="true"></i>
                        <span>Delete</span>
                    </button>
                    <button
                        v-if="props.feed.visibility === 'public' && session.isAuthenticated && !isAuthor"
                        type="button"
                        :disabled="loading"
                        @click="toggleFollow"
                    >
                        <i class="fa-solid fa-bookmark" aria-hidden="true"></i>
                        <span>{{ isFollowing ? "Unfollow" : "Follow" }}</span>
                    </button>
                    <button
                        v-else-if="props.feed.visibility === 'public' && !session.isAuthenticated"
                        type="button"
                        :disabled="loading"
                        @click="loginToFollow"
                    >
                        <i class="fa-solid fa-right-to-bracket" aria-hidden="true"></i>
                        <span>Login to follow</span>
                    </button>
                </section>
            </Window>
        </OverlayTransition>
    </ClientOnly>
</template>
