<script setup lang="ts">
import type { SearchComment } from '@@/shared/types/previews'
import { parseRecordId } from '@@/shared/utils/records'

const props = defineProps<{ comment: SearchComment }>()
const tags = computed(() => [...props.comment.tags, ...props.comment.context.tags])
const contextUrl = computed(() => {
    const record = parseRecordId(props.comment.context.id)
    if (!record || !["post", "link", "gallery"].includes(record.table)) {
        throw new Error("Search comment context is not a supported content record.")
    }

    return `/${record.table}/${record.id}#${encodeURIComponent(props.comment.id)}`
})
const contextName = computed(() => props.comment.context.title)
</script>

<template>
    <ContentVisibility :tags="tags">
        <div class="search-comment clickable box background animate hover-shadow">
            <div class="main box column g-2 p-3" @click="navigateTo(contextUrl)">
                <div class="row wrap g-1">
                    <Votes :target="comment" />
                    <div class="row wrap f-2 g-1">
                        <UserTag class="f-1" :user="comment.user" />
                        <Tag class="f-2" type="link" icon="fa-comment" :label="`Comment On: ${contextName}`" />
                    </div>
                    <div class="row wrap g-1">
                        <Tag v-if="comment.edited" class="meta">
                            <i class="fa-solid fa-stopwatch"></i>
                            {{ formatDate(comment.time) }}
                            <i class="fa-solid fa-eraser"></i>
                            {{ formatDate(comment.timeEdited) }}
                        </Tag>
                        <DurationTag v-else class="meta" :time="comment.time" />
                        <ModerationState :moderation="comment.moderation" content-type="comment" />
                    </div>
                </div>
                <Markdown compact class="content preview" :content="comment.content" />
            </div>
        </div>
    </ContentVisibility>
</template>

<style scoped lang="scss">
.search-comment .main {
    overflow: hidden;
}

</style>