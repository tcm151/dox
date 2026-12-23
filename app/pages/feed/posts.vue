<script setup lang="ts">
import type { PostPreview } from '@@/shared/types/previews'

const session = getSession()
const settings = useSettings()

const posts = useFeedDatasource<PostPreview>("/api/post", {
    sorting: true,
})
</script>

<template>
    <div class="content-width feed column g-2 p-4">
        <Feed :items="posts">
            <template v-if="settings.canPublishPosts" #buttons>
                <button v-if="!settings.app.publications.enabled || !session.isAuthenticated || hasRole(session.user, 'author')" type="button" class="primary px-5" @click="openEditor('post')">
                    <i class="fa-solid fa-feather" aria-hidden="true"></i>
                    <span>Submit</span>
                </button>
            </template>
            <template #item="post">
                <PostPreview :post="post" />
            </template>
        </Feed>
    </div>
</template>
