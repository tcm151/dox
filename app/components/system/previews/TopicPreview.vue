<script setup lang="ts">
import type { Topic } from '@@/shared/types'

const props = defineProps<{
    topic: Topic
}>()

const emit = defineEmits<{
    (event: "refresh"): void
}>()

const alerts = useAlerts()
const session = getSession()
const connections = useFollowing()

const loading = ref<boolean>(false)

async function addTopicAlert() {
    await alerts.add({
        target: props.topic.id
    })
}

async function followTopic() {
    loading.value = true
    await connections.follow(props.topic.id)
    loading.value = false
    emit("refresh")
}

async function unfollowTopic() {
    loading.value = true
    await connections.unfollow(props.topic.id)
    loading.value = false
    emit("refresh")
}

let showFollow = computed(() => {
    return !session.user.topics.following.includes(props.topic.id)
})
</script>

<template>
    <article class="box column g-3 p-5 hover-shadow">
        <section class="row g-2">
            <ProfilePhoto :photo="topic.photo" />
            <div class="row inline between f-1 g-4">
                <h2 class="fw-thick clickable" @click="navigateTo(`/topic/${extractId(topic.id)}`)">
                    {{ extractId(topic.id) }}
                </h2>
                <Authenticated>
                    <div class="row g-1">
                        <ButtonSpinner v-if="showFollow" class="success small" :loading="loading" @click="followTopic">
                            Follow
                        </ButtonSpinner>
                        <ButtonSpinner v-if="!showFollow && !session.moderates(topic.id)" class="danger small" :loading="loading" @click="unfollowTopic">
                            Unfollow
                        </ButtonSpinner>
                        <button class="secondary small" @click="addTopicAlert">
                            <i class="fa-solid fa-bell"></i>
                        </button>
                        <TargetOptions :target="topic" :name="extractId(topic.id) ?? topic.id" />
                    </div>
                </Authenticated>
            </div>
        </section>
        <div class="row wrap g-1">
            <Votes :target="topic" />
            <div class="row fill g-1 f-1">
                <Tag class="fw-normal" type="info">
                    <strong>{{ topic.posts.length }}</strong> posts
                </Tag>
                <Tag class="fw-normal" type="info">
                    <strong>{{ topic.links.length }}</strong> links
                </Tag>
                <Tag class="fw-normal" type="info">
                    <strong>{{ topic.threads.length }}</strong> threads
                </Tag>
                <Tag class="fw-normal" type="info">
                    <strong>{{ topic.galleries.length }}</strong> galleries
                </Tag>
            </div>
            <div class="row fill g-1 f-1">
                <Tag class="fw-normal" type="link">
                    <strong>{{ topic.visits }}</strong> visits
                </Tag>
                <Tag class="fw-normal" type="link" @click="navigateTo(`/topic/${extractId(topic.id)}/followers`)">
                    <strong>{{ topic.followers.length }}</strong> followers
                </Tag>
                <Tag class="fw-normal" type="link">
                    first used <strong>{{ formatDate(topic.firstUsed) }}</strong> ago
                </Tag>
            </div>
        </div>
        <div v-if="topic.description">
            <Markdown compact class="content" :content="topic.description" />
        </div>
    </article>
</template>

<style scoped lang="scss">
div.follow {
    button {
        width: 6rem;
    }
}

</style>