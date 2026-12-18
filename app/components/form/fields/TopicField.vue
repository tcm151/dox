<script setup lang="ts">
import type { Topic } from '@@/shared/types';
import { rules } from "@@/shared/utils/Validator"

const hints = useHints()
const settings = useSettings()

const props = defineProps<{
    topics: {
        text: string
        items: string[]
        add: (topic: string) => void
        remove: (topic: string) => void
    }
}>()
const inputId = useId()

const valid = useValidation()
function validTopic() {
    return !props.topics.text || valid.check(rules.topic.name, props.topics.text)
}

const { data: available } = await useDatasource<Pick<Topic, "id" | "score">[]>("/api/topic/available")

const matchingResults = computed(() => {
    if (props.topics.text && props.topics.text.length > 0) {
        return available.value!.flatMap(topic => {
            const value = extractId(topic.id)
            return value?.toLowerCase().includes(props.topics.text.toLowerCase())
                ? [value]
                : []
        })
    }
    else {
        return []
    }
})

function addTopic() {
    if (props.topics.items.length >= settings.app.topics.perSubmission) {
        hints.addWarning(`You can only add ${settings.app.topics.perSubmission} topics per submission.`)
        props.topics.text = ""
        return
    }
    if (settings.app.topics.restrict && !settings.app.topics.allowed.includes(`topic:${props.topics.text}`)) {
        hints.addWarning("You must use one of the predefined topics.")
        return
    }
    if (props.topics.items.includes(`topic:${props.topics.text}`)) {
        hints.addWarning("You have already added this topic.")
        return
    }
    if (props.topics.text && validTopic()) {
        props.topics.add(props.topics.text)
    }
    else {
        hints.addWarning("That is an invalid topic.")
    }
}

function useTopic(topic: string | undefined) {
    if (topic) {
        props.topics.text = topic
        addTopic()
    }
}

</script>

<template>
    <div class="field" :class="{ 'invalid': !validTopic() }">
        <div class="row inline g-2 mb-2">
            <label class="mb-0" :for="inputId">Topics</label>
            <TopicTag v-for="topic in topics.items" :key="topic" :topic="topic" disable @click="topics.remove(topic)" />
        </div>
        <Autocomplete
            :id="inputId"
            v-model="topics.text"
            mode="search"
            :options="matchingResults"
            :invalid="!validTopic()"
            :wide="true"
            placeholder="press enter to add . . ."
            spellcheck="false"
            @enter="addTopic"
            @select="useTopic"
        />
    </div>
</template>

<style scoped lang="scss">
div.row {
    width: min-content;
    
    label {
        vertical-align: middle;
        line-height: 1.5rem;
    }
}
</style>