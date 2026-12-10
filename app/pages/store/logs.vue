<script setup lang="ts">
import type { PaymentHistory } from "@@/shared/types/payments"

const { data: logs, pending, error, refresh } = await useAuthenticatedDatasource<PaymentHistory[]>("/api/store/purchases/logs")

const expanded = ref<string[]>([])
const logsStatus = computed(() => {
    if (pending.value) return { message: "Loading purchase logs...", color: "info", role: "status" }
    if (error.value) return { message: "Unable to load purchase logs.", color: "danger", role: "alert" }
    if (logs.value?.length === 0) return { message: "No purchase activity has been recorded.", color: "empty-state", role: "status" }
})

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
        <StatusBanner v-if="logsStatus" :status="logsStatus" class="p-4" />
        <template v-else-if="logs?.length">
            <ul class="box column g-2 p-2">
                <li v-for="log in logs" :key="log.id">
                    <article class="column g-1">
                        <div class="row wrap g-1">
                            <Tag type="info f-2 b-0" :label="log.action" @click="toggle(log.id)" />
                            <Tag class="link f-2 b-0" :label="log.target" />
                            <UserTag v-if="log.actor" class="f-1 b-0" :user="log.actor" />
                            <Tag v-else class="link f-1 b-0" icon="fa-robot" label="System" />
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
    </article>
</template>
