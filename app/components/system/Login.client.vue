<script setup lang="ts">
const props = defineProps<{
    visible: boolean
}>()

const hints = useHints()
const events = useEvents()
const session = getSession()

const username = ref("")
const password = ref("")
const usernameId = useId()
const passwordId = useId()

events.subscribe(Trigger.toggleLogin, (name?: string) => {
    if (name) username.value = name
})

function closeLogin() {
    username.value = ""
    password.value = ""
    wrongAttempts.value = 0
    events.publish(Trigger.toggleLogin)
}

const loading = ref<boolean>(false)
function attemptLogin() {
    if (loading.value) return
    return session.requestAccountSwitch(logIn)
}

async function logIn() {
    try {
        loading.value = true
        await session.login(username.value, password.value)
        closeLogin()
    }
    catch (error: any) {
        wrongAttempts.value += 1
        hints.addError("Failed to authenticate.", error)
    }
    finally {
        loading.value = false
    }
}

const wrongAttempts = ref(0)
function forgetPassword() {
    const id = username.value
    events.publish(Trigger.showPopup, {
        title: 'Confirm Password Reset',
        message: 'Are you sure you want to reset your password?',
        accept: async () => {
            await useApi(`/api/profile/password/reset`, {
                body: {
                    id
                }
            })
            hints.addMessage("If an account exists, you may receive a password reset email.")
        },
    })
    closeLogin()
}
</script>

<template>
    <Popup :visible="props.visible" title="Login" width="20rem" :loading="loading" :accept="{ label: 'Login', action: attemptLogin, disabled: session.accountBusy }" :decline="{ label: 'Cancel', action: closeLogin }">
        <div class="form">
            <div class="field">
                <label :for="usernameId">Username</label>
                <input :id="usernameId" v-model="username" type="text" ref="usernameInput" />
            </div>
            <div class="field">
                <label :for="passwordId">Password</label>
                <button v-if="wrongAttempts >= 3" class="forgot" type="button" @click="forgetPassword">
                    Forget Your Password?
                </button>
                <input :id="passwordId" v-model="password" @keyup.enter="attemptLogin" type="password" />
            </div>
        </div>
    </Popup>
</template>

<style scoped lang="scss">
button.forgot {
    align-self: flex-start;
    padding: 0.25rem 0;
    color: var(--danger);
    background-color: transparent;
    text-decoration: underline;
}

button.forgot:hover {
    color: var(--danger);
    background-color: transparent;
}
</style>