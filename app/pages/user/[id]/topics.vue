<script setup lang="ts">
import type { Topic, User } from "@@/shared/types"

const route = useRoute()

const id = route.params.id?.toString()
const { data: user } = useNuxtData<User>(`user:${id}`)
const { data: topics } = await useDatasource<Topic[]>(`/api/user/${id}/topics`)
</script>

<template>
    <article class="content-width column g-2 p-4">
        <template v-if="user">
            <UserPreview :user="user" />
        </template>
        <ul v-if="topics && topics.length > 0" class="box column g-2 p-3">
            <li v-for="topic in topics" :key="topic.id" class="row g-1">
                <Votes :target="topic" />
                <Tag class="f-1 b-0" type="link" :label="extractId(topic.id)" />
                <DurationTag v-if="topic.firstUsed" width="6rem" :time="topic.firstUsed" />
            </li>
        </ul>
        <footer v-else class="box empty-state">
            <p>This user isn't following any topics.</p>
        </footer>
    </article>
</template>
