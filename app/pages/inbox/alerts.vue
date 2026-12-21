<script setup lang="ts">
import type { AlertPreview } from "@@/shared/types/previews"

definePageMeta({
    middleware: (to) => {
        if (ENV.isClient()) {
            const session = getSession()
            if (to.path.startsWith("/inbox") && !session.isAuthenticated) {
                return abortNavigation()
            }
        }
    }
})

const hints = useHints()
const alerting = useAlerts()

const { data: alerts, error, pending, refresh, status } = await useAuthenticatedDatasource<AlertPreview[]>("/api/profile/alert")

const removing = ref(false)
const alertsStatus = computed(() => {
    if (pending.value && !alerts.value) return { message: "Loading alerts...", color: "info", role: "status" }
    if (error.value) return { message: "Unable to load alerts.", color: "danger", role: "alert" }
})

async function removeAlert(target: string) {
    if (removing.value) return

    removing.value = true
    try {
        await alerting.remove(target)
        await refresh()
    }
    catch (error) {
        hints.addHttpError(error, "Unable to remove the alert.")
    }
    finally {
        removing.value = false
    }
}
</script>

<template>
    <article class="content-width column g-2 p-4">
        <header class="row wrap inline between g-2">
            <h1>Alerts</h1>
            <ButtonSpinner class="primary" :loading="pending" @click="refresh">
                <i class="fa-solid fa-refresh" aria-hidden="true"></i>
                <span>Refresh</span>
            </ButtonSpinner>
        </header>
        <StatusBanner v-if="alertsStatus" :status="alertsStatus" />
        <TransitionGroup v-else-if="alerts?.length" name="notifications" tag="ul" class="box column g-2 p-3">
            <li v-for="{ target } in alerts" :key="target.id" class="row inline between g-2">
                <span class="text break">{{ target.name ?? extractId(target.id) }} ({{ target.id.split(":")[0] }})</span>
                <button type="button" class="danger small" :aria-label="`Remove Alert for ${target.name ?? extractId(target.id)}`" :disabled="removing" @click="removeAlert(target.id)">Remove</button>
            </li>
        </TransitionGroup>
        <section v-else-if="status === 'success'" class="box empty-state stacked">
            <p>You don't have any alerts yet.</p>
        </section>
    </article>
</template>