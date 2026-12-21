<script setup lang="ts">
import type { User } from '@@/shared/types'
import type { UserProfileView } from "@@/shared/types/requests"

const props = defineProps<{
    user: User | UserProfileView
}>()

const emit = defineEmits<{
    (event: 'refresh'): void
}>()

const alerts = useAlerts()
const session = getSession()

const following = computed(() => session.user?.following.includes(props.user.id))
const activeMember = computed(() => "membership" in props.user && props.user.membership?.status === "active")
const isOwnProfile = computed(() => props.user.id === session.user?.id)
const isDeletedUser = computed(() => props.user.id === "user:deleted")

const connections = useFollowing()
const loading = ref<boolean>(false)

async function addUserAlert() {
    await alerts.add({
        target: props.user.id
    })
}

async function followUser() {
    loading.value = true
    try {
        if (await connections.follow(props.user.id)) {
            emit('refresh')
        }
    }
    finally {
        loading.value = false
    }
}

async function unfollowUser() {
    loading.value = true
    try {
        if (await connections.unfollow(props.user.id)) {
            emit('refresh')
        }
    }
    finally {
        loading.value = false
    }
}

</script>

<template>
    <article class="box column g-3 p-5">
        <section class="row g-2">
            <ProfilePhoto :photo="user.photo" />
            <div class="name-follow row inline between f-1 g-4">
                <div class="column g-1">
                    <div class="row wrap inline g-2">
                        <h2>{{ user.name }}</h2>
                        <Tag v-if="activeMember" type="positive" label="Member" aria-label="Active community membership" />
                    </div>
                    <a v-if="user.visible !== false && user.link" class="text truncate" :href="user.link">
                        {{ user.link }}
                    </a>
                </div>
                <Authenticated v-if="!isDeletedUser">
                    <div class="row wrap g-2">
                        <button v-if="isOwnProfile" class="small" @click="navigateTo('/profile/account')">
                            <i class="fa-solid fa-address-card"></i>
                            <span>Profile</span>
                        </button>
                        <ButtonSpinner v-else-if="following" class="danger small" :loading="loading" @click="unfollowUser">
                            Unfollow
                        </ButtonSpinner>
                        <ButtonSpinner v-else class="success small" :loading="loading" @click="followUser">
                            Follow
                        </ButtonSpinner>
                        <button v-if="following" class="small" @click="addUserAlert">
                            <i class="fa-solid fa-bell"></i>
                        </button>
                        <TargetOptions v-if="!isOwnProfile" :target="user" :name="user.name" @refresh="emit('refresh')" />
                    </div>
                </Authenticated>
            </div>
        </section>
        <div class="row wrap g-1">
            <Votes :target="user" />
            <Tag class="f-1 fw-normal" type="link">
                <strong>{{ user.visits }}</strong> visits
            </Tag>
            <Tag v-if="user.votes.awards.length" class="f-1 fw-normal" type="link">
                <strong>{{ user.votes.awards.length }}</strong> awards
            </Tag>
            <Tag v-if="user.votes.saves.length" class="f-1 fw-normal" type="link">
                <strong>{{ user.votes.saves.length }}</strong> saves
            </Tag>
            <template v-if="user.visible !== false">
                <Tag class="f-1 fw-normal" type="link" @click="navigateTo(`/user/${extractId(user.id)}/topics`)">
                    <strong>{{ user.topics.length }}</strong> topics
                </Tag>
            </template>
            <div class="row fill f-1 g-1">
                <template v-if="user.visible !== false">
                    <Tag class="f-1 fw-normal" type="info" @click="navigateTo(`/user/${extractId(user.id)}/followers`)">
                        <strong>{{ user.followers.length }}</strong> followers
                    </Tag>
                    <Tag class="f-1 fw-normal" type="info" @click="navigateTo(`/user/${extractId(user.id)}/following`)">
                        <strong>{{ user.following.length }}</strong> following
                    </Tag>
                </template>
                <Tag class="f-1 fw-normal" type="info">
                    joined <strong>{{ formatDate(user.dateJoined ?? "") }}</strong> ago
                </Tag>
            </div>
        </div>
        <div v-if="user.visible == true && user.description" class="column g-2">
            <p>{{ user.description }}</p>
        </div>
        <div v-if="user.visible === false">
            <p>This users profile is private.</p>
        </div>
    </article>
</template>

<style scoped lang="scss">
.name-follow {
    overflow-x: hidden;

    a {
        color: var(--info);
        font-weight: var(--fw-bold);
    }

    a:hover {
        text-decoration: underline;
    }
}
</style>