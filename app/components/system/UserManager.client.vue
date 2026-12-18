<script setup lang="ts">
import type { Profile } from '@@/shared/types'

const props = defineProps<{
    visible: boolean
}>()
const emit = defineEmits<{
    (event: 'close'): void
}>()

const hints = useHints()
const events = useEvents()
const session = getSession()

interface SavedProfile {
    id: string
    name: string
    token: string
}

const accounts = useLocalStorage<SavedProfile[]>("profiles", [])
const otherAccounts = computed(() => {
    return (session.isAuthenticated)
        ? accounts.value.filter(u => u.id != session.user.id)
        : accounts.value
})

events.subscribe(Trigger.authenticatedUser, (payload: { user: Profile, token: string }): void => {
    accounts.value = accounts.value.filter(u => u.id != payload.user.id)
    accounts.value.unshift({
        id: payload.user.id,
        name: payload.user.name,
        token: payload.token,
    })
})

events.subscribe(Trigger.userLoggedOut, ({ user, clear }: { user: Profile, clear: boolean }) => {
    if (clear) {
        accounts.value = accounts.value.filter(u => u.id != user.id)
    }
})

const waiting = ref<string>("")

function selectProfile(profile: SavedProfile) {
    return session.requestAccountSwitch(() => useLogin(profile))
}

async function useLogin(profile: SavedProfile) {
    try {
        waiting.value = profile.id
        const authenticated = await session.authenticate(profile.token)
        if (!authenticated) {
            events.publish(Trigger.toggleUserManager)
            events.publish(Trigger.toggleLogin, profile.name)
            return
        }
        events.publish(Trigger.toggleUserManager)
        hints.addSuccess(`Logged into profile: ${session.user.name}`)
    }
    catch (error: any) {
        events.publish(Trigger.toggleUserManager)
        events.publish(Trigger.toggleLogin, profile.name)
    }
    finally {
        waiting.value = ""
    }
}

async function removeLogin(profile: SavedProfile) {
    try {
        await useApi("/api/profile/logout", {
            headers: {
                Authorization: profile.token
            },
            body: {
                clear: true
            }
        })
        hints.addSuccess(`Removed and invalidated session for ${profile.name}.`)
    }
    catch (error: any) {
        hints.addError("Unable to invalidate session.", error)
    }
    finally {
        accounts.value = accounts.value.filter(a => a.id != profile.id)
    }
}

function newLogin() {
    if (session.accountBusy) return
    events.publish(Trigger.toggleUserManager)
    events.publish(Trigger.toggleLogin)
}

</script>

<template>
    <Window :visible="props.visible" width="20rem" title="Profiles" icon="fa-solid fa-user" @close="emit('close')">
        <div class="column g-2">
            <ul class="column g-2">
                <li v-for="user in otherAccounts" :key="user.id" class="row g-2">
                    <ButtonSpinner class="info f-1" :loading="waiting == user.id" :disabled="session.accountBusy" @click="selectProfile(user)">
                        <span>{{ user.name }}</span>
                    </ButtonSpinner>
                    <button class="link" @click="removeLogin(user)">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </li>
            </ul>
            <button class="link" :disabled="session.accountBusy" @click="newLogin">
                <i class="fa-solid fa-plus" aria-hidden="true"></i>
                <span>New Login</span>
            </button>
        </div>
    </Window>
</template>

<style scoped lang="scss">
</style>