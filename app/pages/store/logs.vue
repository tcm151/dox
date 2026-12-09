<script setup lang="ts">
import type { PurchaseHistory } from "@@/shared/types/payments"

const { data: logs, pending, error, refresh } = await useAuthenticatedDatasource<PurchaseHistory[]>("/api/store/purchases/logs")
const expanded = ref<string[]>([])

function toggle(id: string) {
    if (expanded.value.includes(id)) {
        expanded.value = expanded.value.filter(value => value !== id)
    }
    else {
        expanded.value.push(id)
    }
}
</script>

<template>
    <article class="content-width column g-2 p-4">
        <header class="row wrap inline between g-2">
            <h1>Payment Logs</h1>
            <ButtonSpinner class="primary" :loading="pending" @click="refresh()">
                <i class="fa-solid fa-rotate"></i>
                <span>Refresh</span>
            </ButtonSpinner>
        </header>
        <p v-if="pending" class="box info p-4" role="status">Loading purchase logs...</p>
        <section v-else-if="error" class="box empty-state" role="alert">
            <p>Unable to load purchase logs.</p>
        </section>
        <template v-else-if="logs?.length">
            <ul class="box column g-2 p-2">
                <li v-for="log in logs" :key="log.id">
                    <article class="column g-1">
                        <div class="row wrap g-1">
                            <Tag type="info f-2 b-0" :label="log.action" @click="toggle(log.id)" />
                            <Tag class="link f-2 b-0" :label="log.target" />
                            <UserTag v-if="log.actor" class="f-1 b-0" :user="log.actor" />
                            <Tag v-else class="f-1 b-0" label="System" />
                            <DurationTag width="4rem" :time="log.time" />
                        </div>
                        <CollapseTransition>
                            <template v-if="expanded.includes(log.id)" class="column g-2">
                                <Codeblock language="json" :code="JSON.stringify(log.details, undefined, 4)" />
                            </template>
                        </CollapseTransition>
                    </article>
                </li>
            </ul>
        </template>
        <section v-else-if="logs" class="box empty-state" aria-live="polite">
            <p>No purchase activity has been recorded.</p>
        </section>
    </article>
</template>
