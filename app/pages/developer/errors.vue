<script setup lang="ts">
import type { Error } from '@@/shared/types'

const route = useRoute()
const cache = useCache()

const limit = cache.get<number>("errors.limit", 10)
const codes = cache.get<number[]>("errors.codes", [500])
const start = cache.get<string>("errors.start", "")
const end = cache.get<string>("errors.end", "")
const requestId = computed(() => typeof route.query.requestId === "string" ? route.query.requestId : "")
const lookupId = ref(requestId.value)
    
const { data: errors, pending, refresh } = await useAuthenticatedDatasource<Error[]>("/api/developer/error", {
    query: {
        limit, codes, start, end, requestId,
    }
})

watch(requestId, value => lookupId.value = value)

const advancedFiltersExpanded = ref(false)
let filterChangeTimeout: ReturnType<typeof setTimeout> | undefined

function cancelScheduledSearch() {
    if (!filterChangeTimeout) return
    clearTimeout(filterChangeTimeout)
    filterChangeTimeout = undefined
}

function scheduleSearch() {
    cancelScheduledSearch()
    filterChangeTimeout = setTimeout(() => {
        filterChangeTimeout = undefined
        findRequest()
    }, 100)
}

function findRequest() {
    const query = { ...route.query }
    const value = lookupId.value.trim()
    if (value === requestId.value) return
    if (value) query.requestId = value
    else delete query.requestId

    return navigateTo({ path: route.path, query })
}

onBeforeUnmount(() => cancelScheduledSearch())

function toggleStatus(code: number) {
    if (codes.value.includes(code)) {
        codes.value = codes.value.filter(c => c != code)
    }
    else {
        codes.value.push(code)
    }
}

function selectStatus(code: number) {
    codes.value = [code]
}

const expanded = ref<string[]>([])
watch([requestId, errors], ([id, currentErrors]) => {
    if (!id) {
        expanded.value = []
        return
    }

    const matchingError = currentErrors?.find(error => error.request.id === id)
    expanded.value = matchingError ? [matchingError.id] : []
}, { immediate: true })

function toggle(id: string) {
    if (expanded.value.includes(id)) {
        expanded.value = expanded.value.filter(e => e != id)
    }
    else {
        expanded.value.push(id)
    }
}
</script>
    
<template>
    <article class="content-width column g-2 p-4">
        <header class="row wrap inline between g-2">
            <h1>Errors</h1>
            <ButtonSpinner class="primary" :loading="pending" @click="refresh()">
                <i class="fa-solid fa-refresh"></i>
                Refresh
            </ButtonSpinner>
        </header>
        <section class="column g-2">
            <form class="box filters row wrap inline g-2 p-2" @submit.prevent="findRequest" @change="scheduleSearch" @input="cancelScheduledSearch">
                <div class="field b-double">
                    <div class="row wrap g-1">
                        <template v-for="code in [400, 401, 403, 404, 405, 409, 429, 500, 501, 502, 503]" :key="code">
                            <button class="danger" :class="{ active: codes.includes(code) }" @click="toggleStatus(code)" @click.ctrl="selectStatus(code)">
                                {{ code }}
                            </button>
                        </template>
                    </div>
                </div>
                <div class="row g-1 f-1">
                    <div class="field f-1 b-0">
                        <select v-model.number="limit" aria-label="Results">
                            <option value="10">10 Results</option>
                            <option value="25">25 Results</option>
                            <option value="50">50 Results</option>
                            <option value="100">100 Results</option>
                            <option value="250">250 Results</option>
                        </select>
                    </div>
                    <button type="button" class="danger" aria-label="Advanced Filters" :aria-expanded="advancedFiltersExpanded" @click="advancedFiltersExpanded = !advancedFiltersExpanded" @keyup.enter.stop>
                        <i :class="advancedFiltersExpanded ? 'fa-solid fa-angles-up' : 'fa-solid fa-angles-down'" aria-hidden="true" />
                    </button>
                </div>
                <div v-if="advancedFiltersExpanded" class="row wrap g-2 f-1">
                    <div class="field f-2 b-0">
                        <label for="error-start">Since</label>
                        <input id="error-start" type="date" v-model="start">
                    </div>
                    <div class="field f-2 b-0">
                        <label for="error-end">Until</label>
                        <input id="error-end" type="date" v-model="end">
                    </div>
                    <div class="field f-2 b-0">
                        <label for="request-id">ID</label>
                        <input id="request-id" class="f-1" v-model="lookupId" type="search" autocomplete="off" spellcheck="false">
                    </div>
                </div>
            </form>
            <ul v-if="errors && errors.length > 0" class="box column g-1 p-2">
                <li v-for="error in errors" :key="error.id" class="column g-1">
                    <div class="row g-1">
                        <Tag type="danger" :label="error.status" />
                        <Tag class="text truncate f-1" type="link" :label="error.description" @click="toggle(error.id)" />
                        <DurationTag width="4rem" :time="error.time" />
                    </div>
                    <CollapseTransition>
                        <section v-if="expanded.includes(error.id)" class="column g-2">
                            <Codeblock :code="`${error.stack}\n\n${JSON.stringify({ ...error.request, data: error.data }, undefined, 4)}`" />
                        </section>
                    </CollapseTransition>
                </li>
            </ul>
            <section v-else-if="errors" class="empty-state" aria-live="polite">
                <p v-if="requestId">No matching error was found.</p>
                <p v-else>No errors match the current filters.</p>
            </section>
        </section>
    </article>
</template>

<style scoped lang="scss">
article {
    @include fit-width(80rem, 1rem);
}



div.field {
    label {
        font-weight: var(--fw-bold);
    }
    .danger.active {
        background-color: var(--danger);
        color: var(--danger-contrast);
    }
}

div.filters {
    .field label {
        margin-bottom: 0.25rem;
    }
}
</style>