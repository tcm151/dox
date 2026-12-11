<script setup lang="ts">
import type { Sortable } from '@@/shared/types'
import type { UserProfileView } from "@@/shared/types/requests"

const route = useRoute()

const id = route.params.id?.toString()
await useDatasource(`/api/user/${id}/visit`)

const user = await useDatasource<UserProfileView>(`/api/user/${id}`, {
    key: `user:${id}`,
})

const feed = useFeedDatasource<Sortable>(`/api/user/${id}/feed`, {
    sorting: true,
})
</script>


<template>
    <article class="content-width column g-2 p-4">
        <UserPreview v-if="user.data.value" :user="user.data.value" @refresh="user.refresh" />
        <Feed v-if="user.data.value?.visible === true" :items="feed">
            <template #item="item">
                <MultiPreview :item="item" />
            </template>
        </Feed>
    </article>
</template>
