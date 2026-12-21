<script setup lang="ts">
const props = defineProps<{
    target: string
}>()

const alerts = useAlerts()
const session = getSession()

const showBell = computed(() => {
    return session.user.following.includes(props.target)
        || session.user.topics.following.includes(props.target)
        || props.target.split(":")[0] == "publication"
})

async function toggleAlert() {
    if (session.hasAlertFor(props.target)) {
        await alerts.remove(props.target)
    }
    else {
        await alerts.add(props.target)
    }
}

</script>

<template>
    <button v-if="showBell" class="alert-bell small" @click="toggleAlert">
        <i v-if="session.hasAlertFor(props.target)" class="fa-solid fa-bell-slash"></i>
        <i v-else class="fa-solid fa-bell"></i>
    </button>
</template>

<style scoped>
.alert-bell {
    width: 3rem;
}
</style>