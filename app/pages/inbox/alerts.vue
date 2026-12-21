<script setup lang="ts">

definePageMeta({
    middleware: (to, from) => {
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

const { data: alerts, pending, refresh } = await useAuthenticatedDatasource<string[]>("/api/profile/alert")

async function removeAlert(target: string) {
    await alerting.remove(target)
    await refresh()
}
</script>

<template>
    <article v-if="alerts" class="content-width p-4">
        <header class="row inline between g-2 mb-2">
            <h1>Alerts</h1>
            <div class="row g-2">
                <ButtonSpinner class="primary" :loading="pending" @click="refresh">
                    <i class="fa-solid fa-refresh"></i>
                    <span>Refresh</span>
                </ButtonSpinner>
            </div>
        </header>
        <section v-if="alerts.length > 0" class="box column g-2 p-2">
            <TransitionGroup name="notifications" tag="ul" class="column g-2">
                <li v-for="target in alerts" :key="target" class="row g-1">
                    <Tag class="secondary f-1" :label="target" />
                    <Tag class="danger" label="Remove" icon="fa-trash-can" @click="removeAlert(target)" />
                </li>
            </TransitionGroup>
        </section>
        <section class="box empty-state stacked" v-else>
            <p>You don't have any alerts setup yet.</p>
        </section>
    </article>
</template>

<style scoped lang="scss">
</style>