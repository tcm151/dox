<script setup lang="ts">
import type { Thread } from '@@/shared/types'
import ThreadReply from './ThreadReply.vue'

defineProps<{
    threads: Thread[]
    loadMoreLabel?: string
}>()

const emit = defineEmits<{
    (event: 'reply'): void
}>()

const replyingTo = ref<string>()
const submitting = ref(false)

function isThreadLoadMore(item: Thread): boolean {
    return item.id === "thread:load_more"
}

function toggleReply(target: Thread) {
    if (submitting.value) return

    if (replyingTo.value === target.id) {
        cancelReply()
    }
    else {
        replyingTo.value = target.id
    }
}

function cancelReply() {
    replyingTo.value = undefined
}
</script>

<template>
    <div class="thread box row hover-shadow">
        <aside class="indent-line br-small ml-4 my-4" aria-hidden="true" />
        <div class="main f-1 p-4">
            <ol class="column g-2">
                <li v-for="thread in threads" :key="thread.id">
                    <Tag v-if="isThreadLoadMore(thread)" class="primary mb-3" icon="fa-ellipsis" :label="loadMoreLabel ?? 'More replies omitted'" />
                    <ThreadReply v-else
                        :thread="thread"
                        :active="replyingTo === thread.id"
                        @reply="toggleReply(thread)"
                        @cancel="cancelReply"
                        @submitting="submitting = $event"
                        @updated="emit('reply')"
                    />
                </li>
            </ol>
        </div>
    </div>
</template>

<style scoped lang="scss">

.thread {
    .indent-line {
        background-color: var(--secondary-1);
        flex: 0 0 8px;
    }

    .indent-line:hover {
        background-color: var(--secondary-2);
    }

    .main {
        overflow: hidden;
    }
}

</style>