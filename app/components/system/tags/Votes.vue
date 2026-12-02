<script setup lang="ts">
import type { Voteable } from '@@/shared/types'

const vote = useVoting()
const session = getSession()
const settings = useSettings()

const props = defineProps<{
    target: Pick<Voteable, "id" | "votes">
}>()

type VoteType = "positive" | "misleading" | "negative"
const keys = reactive<Record<VoteType, number>>({
    positive: 0,
    misleading: 0,
    negative: 0,
})
const animating = reactive<Record<VoteType, boolean>>({
    positive: false,
    misleading: false,
    negative: false,
})

function handleVote(type: VoteType) {
    if (session.isAuthenticated && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        animating[type] = true
        keys[type]++
    }

    void vote[type](props.target)
}

function clearAnimation(type: VoteType) {
    animating[type] = false
}

</script>

<template>
    <div v-if="settings.app.voting.enabled" class="row g-1">
        <ClientOnly>
            <Tag
                :key="keys.positive"
                type="positive"
                width="2rem"
                :class="{ voted: target.votes.positive.includes(session.user.id), 'vote-state-change': animating.positive }"
                @click.stop="handleVote('positive')"
                @animationend="clearAnimation('positive')"
            >
                {{ target.votes.positive.length }}
            </Tag>
            <Tag v-if="settings.app.voting.misleading"
                :key="keys.misleading"
                type="misleading"
                width="2rem"
                :class="{ voted: target.votes.misleading.includes(session.user.id), 'vote-state-change': animating.misleading }"
                @click.stop="handleVote('misleading')"
                @animationend="clearAnimation('misleading')"
            >
                {{ target.votes.misleading.length }}
            </Tag>
            <Tag v-if="settings.app.voting.negative"
                :key="keys.negative"
                type="negative"
                width="2rem"
                :class="{ voted: target.votes.negative.includes(session.user.id), 'vote-state-change': animating.negative }"
                @click.stop="handleVote('negative')"
                @animationend="clearAnimation('negative')"
            >
                {{ target.votes.negative.length }}
            </Tag>
        </ClientOnly>
    </div>
</template>