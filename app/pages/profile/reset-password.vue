<script setup lang="ts">
import { rules } from "@@/shared/utils/Validator"

definePageMeta({
    layout: 'simple'
})

const hints = useHints()
const valid = useValidation()
const events = useEvents()

const route = useRoute()
const id = route.query['id']

if (typeof id !== "string" || !id) {
    throw createError({
        statusCode: 400,
        statusMessage: "Invalid password reset link.",
    })
}

const reset = await useApi<{ email: string }>("/api/profile/password/reset/email", {
    body: { id },
})
const email = ref(reset.email)
const emailId = useId()
const password = ref("")
const confirmation = ref("")

async function resetPassword() {
    if (!valid.check(rules.user.email, email.value)) {
        hints.addWarning("Invalid email.")
        return
    }
    if (!valid.check(rules.user.password, password.value) || !valid.check(rules.user.password, confirmation.value)) {
        hints.addWarning("Invalid password.")
        return
    }
    if (password.value !== confirmation.value) {
        hints.addWarning("Passwords entered are not identical")
        return
    }
    await useApi("/api/profile/password/confirm", {
        body: {
            id: id,
            email: email.value,
            password: password.value
        }
    })
    email.value = ""
    password.value = ""
    confirmation.value = ""
    events.publish(Trigger.toggleLogin)
    navigateTo("/feed")
}

function invalidEmail() {
    return email.value !== '' && !valid.check(rules.user.email, email.value)
}

function invalidPassword(password: string) {
    return password !== '' && !valid.check(rules.user.password, password)
}

function differentPasswords() {
    return confirmation.value !== '' && password.value !== confirmation.value
}
</script>

<template>
    <article class="column g-4 p-6">
        <section class="box form g-4 p-5">
            <h2>Reset Password</h2>
            <div class="field mt-2" :class="{ invalid: invalidEmail() }">
                <label :for="emailId">Email</label>
                <input :id="emailId" type="email" :value="email" readonly />
            </div>
            <div class="field" :class="{ invalid: invalidPassword(password) || differentPasswords() }">
                <label for="password">New Password</label>
                <input id="password" type="password" v-model="password" />
            </div>
            <div class="field" :class="{ invalid: invalidPassword(confirmation) || differentPasswords() }">
                <label for="confirmation">Confirm Password</label>
                <input id="confirmation" type="password" v-model="confirmation" />
            </div>
            <div class="row g-2 mt-2">
                <button class="success" @click="resetPassword">
                    <i class="fa-solid fa-key"></i>
                    <span>Confirm Password</span>
                </button>
                <button class="danger" @click="navigateTo('/feed')">
                    <i class="fa-solid fa-ban"></i>
                    <span>Cancel</span>
                </button>
            </div>
        </section>
    </article>
</template>

<style scoped lang="scss">
article {
    @include fit-width(30rem, 1rem);
}
</style>