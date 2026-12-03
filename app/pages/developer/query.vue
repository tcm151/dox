<script setup lang="ts">
const cache = useCache()
const hints = useHints()

const tab = cache.get<string>("query.tab", () => "History")
const query = cache.get<string>("query.sql", () => "")
const results = cache.get<any[]>("query.results", () => [])
const history = cache.get<string[]>("query.history", () => [])
const selectedResult = cache.get<number>("query.selectedResult", () => 0)
const errorMessage = cache.get<string>("query.error", () => "")

function removeFromHistory(query: string) {
    history.value = history.value.filter(h => h !== query)
    hints.addSuccess("Query removed from history")
}

const loading = ref<boolean>(false)
async function submitQuery() {
    try {
        loading.value = true
        results.value = await useApi<any[]>("/api/developer/database/query", {
            body: {
                query: query.value
            }
        })
        
        errorMessage.value = ""
        history.value = history.value.filter(q => q !== query.value)
        history.value.unshift(query.value)
        if (results.value.length > 0) {
            selectedResult.value = results.value.length-1
        }
        tab.value = 'Results'
        if (resultTabs.value) {
            resultTabs.value.scrollTo({
                left: resultTabs.value.scrollWidth,
                behavior: 'smooth'
            })
        }
    }
    catch (error: unknown) {
        const message = readHttpError(error).message ?? "Failed to run query."
        hints.addError(message, error)
        errorMessage.value = message
        tab.value = "Error"
        results.value = []
    }
    finally {
        loading.value = false
    }
}

const resultTabs = useTemplateRef<HTMLDivElement>("result-tabs")

const tabTitles = computed(() => {
    let queries = history.value[0]?.split(";") ?? []
    return queries.filter(q => q.trim() != "")
        .map(q => {
            if (q.trim().length > 32) {
                return q.trim().slice(0, 32) + '...'
            }
            else {
                return q.trim().slice(0, 32)
            }
        })
})
</script>

<template>
    <article class="database-query content-width row g-2 my-4">
        <section class="left box column g-2 p-4">
            <section class="editor f-1 column g-2">
                <header class="row g-2">
                    <button class="danger" @click="query = ''">
                        <i class="fa-solid fa-eraser"></i>
                        <span>Clear</span>
                    </button>
                    <ButtonSpinner class="success f-1" :loading="loading" @click="submitQuery">
                        <i class="fa-solid fa-paper-plane"></i>
                        <span>Submit</span>
                    </ButtonSpinner>
                    <button class="link" @click="navigateTo('https://surrealdb.com/docs/surrealql/', { open: { target: '_blank' } })">
                        <i class="fa-solid fa-file-code"></i>
                        <span>Docs</span>
                    </button>
                </header>
                <div class="field f-1">
                    <textarea class="f-1" rows="8" spellcheck="false" @keydown.enter.alt.prevent="submitQuery" v-model="query" />
                </div>
            </section>
        </section>
        <section class="right box column g-2 p-4">
            <nav class="row g-2" aria-label="Query views">
                <button v-if="errorMessage != ''"  class="danger f-1" @click="tab = 'Results'">
                    <i class="fa-solid fa-triangle-exclamation"></i>
                    <span>Error</span>
                </button>
                <button v-else class="link f-1" @click="tab = 'Results'">
                    <i class="fa-solid fa-square-poll-horizontal"></i>
                    <span>Results</span>
                </button>
                <button class="link f-1" @click="tab = 'History'">
                    <i class="fa-solid fa-book"></i>
                    <span>History</span>
                </button>
            </nav>
            <section v-if="tab == 'Error'">
                <Codeblock class="error" language="text" :code="errorMessage" />
            </section>
            <section v-if="tab == 'Results'" class="results column">
                <nav v-if="results.length > 0" class="tabs row" aria-label="Query results" ref="result-tabs">
                    <button v-for="(label, index) in tabTitles" :key="index" type="button" class="result px-4 py-2" :class="{ active: selectedResult == index }" @click="selectedResult = index">
                        {{ label }}
                    </button>
                    <button type="button" class="clear px-4 py-2" @click="results = []">
                        <i class="fa-solid fa-eraser"></i>
                    </button>
                </nav>
                <template v-for="(result, index) in results">
                    <Codeblock v-if="selectedResult == index" class="br-none" language="json" :code="JSON.stringify(result, undefined, 4)" />
                </template>
            </section>
            <ol v-if="tab == 'History'" class="history column g-2 f-1" aria-label="Query history">
                <li v-for="(item, index) in history" :key="index">
                    <article class="query">
                        <Codeblock language="sql" :code="item" />
                        <footer class="tools row g-3 p-3">
                            <button type="button" class="p-0" @click="query = item">
                                <i class="fa-solid fa-rotate"></i>
                            </button>
                            <button type="button" class="p-0" @click="removeFromHistory(item)">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                        </footer>
                    </article>
                </li>
            </ol>
        </section>
    </article>
</template>

<style scoped lang="scss">
.database-query {
    @include fit-width(2000px, 1rem);
    height: stretch;
    overflow: hidden;

    .left {
        flex: 5 1;
    }

    .right {
        flex: 5 1;
        overflow: hidden;
    }

    @media (max-width: 1200px) {
        @include flex-v;

        .left {
            flex: 1 1;
        }

        .right {
            flex: 10 1;
        }

        .editor textarea {
            flex: none;
            resize: vertical;
        }
    }
}

.editor {
    textarea {
        resize: none;
        font-weight: var(--fw-normal);
        font-family: "Source Code Pro", monospace;
    }
}

.history {
    min-height: 0;
    overflow-y: auto;

    > li {
        flex: none;
    }

    .query {
        position: relative;

        .tools {
            inset: 0 0 auto auto;
            position: absolute;

            button {
                background-color: transparent;
            }

            button:hover {
                background-color: var(--secondary-3);
            }
        }
    }
}

.results {
    overflow-y: auto;
    overflow-x: hidden;

    :deep(.codeblock) {
        overflow-y: auto;
    }

    nav.tabs {
        overflow-x: auto;
        min-height: min-content;
        border-radius: 0.25rem 0.25rem 0 0;
        border-bottom: 1px solid var(--secondary-2);

        &::-webkit-scrollbar {
            display: none;
        }

        button.result {
            font-weight: var(--fw-normal);
            font-family: "Source Code Pro", monospace;
            white-space: nowrap;
            border-right: 1px solid var(--secondary-1);
            background-color: var(--secondary-2);
            border-radius: 0;
        }

        button.result:hover {
            text-decoration: underline;
            color: inherit;
            background-color: var(--secondary-2);
        }

        button.result.active {
            background-color: var(--secondary-1);
        }

        button.clear {
            background-color: var(--secondary-2);
            border-radius: 0 0.25rem 0 0;
        }

        button.clear:hover {
            color: var(--danger-dark);
            background-color: var(--secondary-2);
        }
    }
}
</style>
