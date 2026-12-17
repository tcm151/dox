<script setup lang="ts">
import type { Link } from "@@/shared/types"

const settings = useSettings()
const links = useFeedDatasource<Link>("/api/link", {
    sorting: true,
})
</script>

<template>
    <div class="content-width feed column g-2 p-4">
        <Feed :items="links">
            <template #buttons>
                <button v-if="settings.canPublishLinks" type="button" class="primary px-5" @click="openEditor('link')">
                    <i class="fa-solid fa-link" aria-hidden="true"></i>
                    <span>Submit</span>
                </button>
            </template>
            <template #item="link">
                <LinkPreview :link="link" />
            </template>
        </Feed>
    </div>
</template>