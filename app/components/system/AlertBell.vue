<script setup lang="ts">
const props = defineProps<{
    target: string
}>()

const hints = useHints()
const alerts = useAlerts()
const session = getSession()

const pending = ref(false)
const enabled = computed(() => session.hasAlertFor(props.target))
const label = computed(() => {
    if (enabled.value) return "Remove Alert"
    return "Enable Alert"
})

const showBell = computed(() => {
    if (!session.isAuthenticated) return false

    return session.user.following.includes(props.target)
        || session.user.topics.following.includes(props.target)
        || props.target.startsWith("publication:")
})

async function toggleAlert() {
    if (pending.value) return

    pending.value = true
    try {
        if (enabled.value) {
            await alerts.remove(props.target)
        }
        else {
            await alerts.add(props.target)
        }
    }
    catch (error) {
        hints.addHttpError(error, "Unable to update the alert.")
    }
    finally {
        pending.value = false
    }
}

</script>

<template>
    <button v-if="showBell" type="button" class="alert-bell small" :aria-label="label" :title="label" :disabled="pending" @click="toggleAlert">
        <i v-if="enabled" class="fa-solid fa-bell-slash" aria-hidden="true"></i>
        <i v-else class="fa-solid fa-bell" aria-hidden="true"></i>
    </button>
</template>

<style scoped>
.alert-bell {
    width: 3rem;
}
</style>