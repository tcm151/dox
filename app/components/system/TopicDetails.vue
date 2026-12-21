<script setup lang="ts">
import type { Topic } from '@@/shared/types'

defineProps<{
    topic: Topic
    relatedTopics?: { id: string, count: number }[]
}>()

const session = getSession()
const moderator = useModeration()
const isAdmin = computed(() => hasRole(session.user, "admin"))
</script>

<template>
    <aside class="topic-details box column g-2 p-4">
        <Tag v-if="topic.status === 'locked'" type="warning" icon="fa-lock" label="Locked" />
        <Authenticated>
            <button v-if="session.moderates(topic.id) || isAdmin" type="button" class="small" @click="navigateTo(`/topic/${extractId(topic.id)}/tools/profile`)">
                <i class="fa-solid fa-address-card" aria-hidden="true"></i>
                Profile
            </button>
            <button v-if="moderator.canRequest(topic)" type="button" class="small" @click="moderator.request(topic)">
                <i class="fa-solid fa-hand" aria-hidden="true"></i>
                Request Moderator
            </button>
        </Authenticated>

        <section class="column g-1">
            <h3>Moderators</h3>
            <ul v-if="topic.moderators.length > 0" class="column g-1">
                <li v-for="mod in topic.moderators" :key="mod.id">
                    <UserTag :user="mod" />
                </li>
            </ul>
            <Tag v-else type="danger" label="None" />
        </section>
        <section v-if="relatedTopics && relatedTopics.length" class="column g-1">
            <h3>Related Topics</h3>
            <ul class="column g-1">
                <li v-for="relatedTopic in relatedTopics" :key="relatedTopic.id">
                    <TopicTag :topic="relatedTopic.id" />
                </li>
            </ul>
        </section>
        <section v-if="topic.rules" class="column g-1">
            <h3>Rules</h3>
            <Markdown compact class="content" :content="topic.rules" />
        </section>
    </aside>
</template>
