<script setup lang="ts">
import type { Comment, Gallery, Link, Post, Recording } from "@@/shared/types"

defineOptions({ name: "CommentTree" })

const props = defineProps<{
    comments: Comment[]
    parentId: Comment["replyTo"]
    discussion: Post | Link | Gallery | Recording
    editingCommentId?: string
}>()

const emit = defineEmits<{
    (event: "refresh"): void
    (event: "options", comment: Comment): void
    (event: "finish-edit"): void
}>()

const children = computed(() => props.comments.filter(comment => comment.replyTo === props.parentId))
const collapsedComments = ref<string[]>([])

function isCollapsed(commentId: string) {
    return collapsedComments.value.includes(commentId)
}

function toggleComment(commentId: string) {
    if (isCollapsed(commentId)) {
        collapsedComments.value = collapsedComments.value.filter(id => id !== commentId)
    }
    else {
        collapsedComments.value.push(commentId)
    }
}

function hasReplies(comment: Comment) {
    return props.comments.some(child => child.replyTo === comment.id)
}
</script>

<template>
    <ul>
        <CollapseTransition group :speed="200">
            <li v-for="comment in children" :key="comment.id" class="comment-tree-item row" :class="{ collapsed: isCollapsed(comment.id) }">
                <button
                    type="button"
                    class="indent-line br-small mr-2"
                    :aria-label="isCollapsed(comment.id) ? 'Expand comment' : 'Collapse comment'"
                    :aria-expanded="!isCollapsed(comment.id)"
                    @click="toggleComment(comment.id)"
                />
                <div class="f-1">
                    <CommentPreview
                        :comment="comment"
                        :discussion="discussion"
                        :editing="editingCommentId === comment.id"
                        :collapsed="isCollapsed(comment.id)"
                        @refresh="emit('refresh')"
                        @options="emit('options', $event)"
                        @finish-edit="emit('finish-edit')"
                    >
                        <template #children>
                            <CommentTree
                                v-if="hasReplies(comment)"
                                class="ml-2"
                                :comments="props.comments"
                                :parent-id="comment.id"
                                :discussion="discussion"
                                :editing-comment-id="editingCommentId"
                                @refresh="emit('refresh')"
                                @options="emit('options', $event)"
                                @finish-edit="emit('finish-edit')"
                            />
                        </template>
                    </CommentPreview>
                </div>
            </li>
        </CollapseTransition>
    </ul>
</template>

<style scoped lang="scss">
.indent-line {
    background-color: var(--light-1);
    flex: 0 0 8px;
}

button.indent-line {
    appearance: none;
    border: 0;
    padding: 0;
    cursor: pointer;
}

.indent-line:hover {
    background-color: var(--light-2);
}

.comment-tree-item.collapsed .indent-line {
    background-color: var(--light-2);
}

.comment-tree-item:not(:last-child) {
    margin-bottom: 0.5rem;
}
</style>
