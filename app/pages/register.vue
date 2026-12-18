<script setup lang="ts">
import { getSafeReturnPath } from "@@/shared/utils/returnTo"
import { rules } from "@@/shared/utils/Validator"

definePageMeta({
    layout: 'middle'
})

const route = useRoute()
const settings = useSettings()

const mode = computed(() => settings.app.admin.registration.mode)
const referrer = typeof route.query.referral === "string" ? route.query.referral : undefined
const registration = ref(typeof route.query.registration === "string" ? route.query.registration : "")

const hints = useHints()
const valid = useValidation()
const session = getSession()
const returnTo = computed(() => getSafeReturnPath(route.query.returnTo))

const email = ref("")
const username = ref("")
const password = ref("")
const confirmation = ref("")
const requestEmail = ref("")
const requestMessage = ref("")
const requestSubmitted = ref(false)
const invitationStatus = ref<"idle" | "checking" | "valid" | "invalid" | "error">(
    registration.value.trim() ? "checking" : "idle",
)
const invitationError = ref("")

const requiresInvitation = computed(() =>
    mode.value === "invite" || (mode.value === "request" && registration.value.trim() !== ""),
)
const invitationValidated = computed(() => invitationStatus.value === "valid")
const showRegistration = computed(() =>
    mode.value === "public" || (requiresInvitation.value && invitationValidated.value),
)
const showInvitationCheck = computed(() =>
    mode.value === "invite" || (mode.value === "request" && registration.value.trim() !== ""),
)
const showRequestForm = computed(() =>
    mode.value === "request" && registration.value.trim() === "",
)

async function validateInvitation() {
    const code = registration.value.trim()
    if (!code) return

    invitationStatus.value = "checking"
    email.value = ""

    try {
        const invitation = await useApi<{ email: string }>("/api/registration/validate", {
            body: { registration: code },
        })
        if (registration.value.trim() !== code) return
        email.value = invitation.email
        invitationStatus.value = "valid"
    }
    catch (error: any) {
        if (registration.value.trim() === code) {
            if (error.statusCode === 400 || error.statusCode === 404) {
                invitationStatus.value = "invalid"
            }
            else {
                invitationError.value = error.data?.message ?? "Unable to verify your invitation. Please try again."
                invitationStatus.value = "error"
            }
        }
    }
}

watch(registration, (code) => {
    invitationStatus.value = "idle"
    invitationError.value = ""
    email.value = ""
    if (code.trim() !== "" && mode.value !== "public") {
        void validateInvitation()
    }
})

onMounted(() => {
    if (registration.value.trim() !== "" && mode.value !== "public") {
        void validateInvitation()
    }
})

watch(() => route.query.registration, (value) => {
    const code = typeof value === "string" ? value : ""
    if (registration.value !== code) {
        registration.value = code
    }
})

const submitting = ref<boolean>(false)
async function register() {
    if (requiresInvitation.value && !invitationValidated.value) {
        hints.addWarning("Your invitation must be verified before registering.")
        return
    }
    if (!valid.check(rules.user.email, email.value)) {
        hints.addWarning("Invalid email.")
        return
    }

    if (!valid.check(rules.user.name, username.value)) {
        hints.addWarning("Invalid username.")
        return
    } 

    if (!valid.check(rules.user.password, password.value) || !valid.check(rules.user.password, confirmation.value)) {
        hints.addWarning("Invalid password.")
        return
    } 
    if (password.value !== confirmation.value) {
        hints.addWarning("Passwords do not match.")
        return
    }
    try {
        submitting.value = true
        const result = await useApi<string>("/api/user/register", {
            body: {
                email: email.value,
                username: username.value,
                password: password.value,
                referral: referrer,
                registration: requiresInvitation.value ? registration.value.trim() : undefined,
            },
        })

        await session.authenticate(result)
        hints.addSuccess('Created account successfully!')
        navigateTo(returnTo.value)
    }
    catch (error: any) {
        hints.addError(error.data?.message ?? "Failed to register your account.", error)
    }
    finally {
        submitting.value = false
    }
}

async function requestAccess() {
    if (!valid.check(rules.user.email, requestEmail.value)) {
        hints.addWarning("Invalid email.")
        return
    }
    if (!valid.check(rules.registration.requestMessage, requestMessage.value)) {
        hints.addWarning(`The message cannot be longer than ${rules.registration.requestMessage.maxLength} characters.`)
        return
    }

    try {
        submitting.value = true
        await useApi("/api/registration/request", {
            body: {
                email: requestEmail.value,
                message: requestMessage.value || undefined,
            },
        })
        requestSubmitted.value = true
        hints.addSuccess("Your registration request was submitted.")
    }
    catch (error: any) {
        hints.addError(error.data?.message ?? "Failed to submit your registration request.", error)
    }
    finally {
        submitting.value = false
    }
}

function invalidEmail() {
    return email.value !== '' && !valid.check(rules.user.email, email.value)
}

function invalidUsername() {
    return username.value !== '' && !valid.check(rules.user.name, username.value)
}

function invalidPassword(password: string) {
    return password !== '' && !valid.check(rules.user.password, password)
}

function differentPasswords() {
    return confirmation.value !== '' && password.value !== confirmation.value
}
</script>

<template>
    <article class="column g-2">
        <template v-if="showRegistration">
            <div v-if="referrer" class="text center">
                <p>Referral: {{ referrer }}</p>
            </div>
            <div class="box br-medium p-5">
                <h1 class="mb-4">Register</h1>
                <div class="form">
                    <div class="field" :class="{ invalid: invalidEmail() }">
                        <label for="email">Email</label>
                        <input id="email" type="email" spellcheck="false" :readonly="requiresInvitation" v-model="email">
                    </div>
                    <div class="field" :class="{ invalid: invalidUsername() }">
                        <label for="username">Username</label>
                        <input id="username" type="text" spellcheck="false" title="/^[\w]{3,32}$/" v-model="username">
                    </div>
                    <div class="field" :class="{ invalid: invalidPassword(password) }">
                        <label for="password">Password</label>
                        <input id="password" type="password" spellcheck="false" title="/^[\S]{8,64}$/" v-model="password">
                    </div>
                    <div class="field" :class="{ invalid: invalidPassword(confirmation) || differentPasswords() }">
                        <label for="confirmation">Confirm Password</label>
                        <input id="confirmation" type="password" spellcheck="false" title="/^[\S]{8,64}$/" @keydown.enter="register" v-model="confirmation">
                    </div>
                    <div class="row g-2 mt-4">
                        <ButtonSpinner class="success f-1" :loading="submitting" @click="register">
                            <i class="fa-solid fa-paper-plane"></i>
                            Register
                        </ButtonSpinner>
                        <button class="danger" @click="navigateTo('/feed')">
                            <i class="fa-solid fa-ban"></i>
                            Cancel
                        </button>
                    </div>
                </div>
            </div>
        </template>
        <template v-else-if="showInvitationCheck">
            <div class="box br-medium p-5">
                <h1 class="mb-4">Invitation Required</h1>
                <p v-if="invitationStatus === 'checking'">Checking your invitation...</p>
                <p v-else-if="invitationStatus === 'invalid'">This invitation is no longer valid.</p>
                <p v-else-if="invitationStatus === 'error'">{{ invitationError }}</p>
                <p v-else>A valid invitation is required to register.</p>
                <div class="row g-2 mt-3">
                    <button v-if="mode === 'request' && invitationStatus === 'invalid'" class="success f-1" @click="navigateTo('/register')">
                        <i class="fa-solid fa-envelope"></i>
                        <span>Request Invite</span>
                    </button>
                    <button v-if="invitationStatus === 'error'" class="warning f-1" @click="validateInvitation">
                        <i class="fa-solid fa-rotate"></i>
                        <span>Retry</span>
                    </button>
                    <button class="danger f-1" @click="navigateTo('/feed')">
                        <i class="fa-solid fa-ban"></i>
                        <span>Cancel</span>
                    </button>
                </div>
            </div>
        </template>
        <template v-else-if="showRequestForm">
            <div v-if="requestSubmitted" class="box br-medium column g-2 p-5">
                <h1>Request Submitted</h1>
                <p>An administrator will review your request and email an invitation if it is approved.</p>
            </div>
            <div v-else class="box br-medium p-5">
                <h1 class="mb-4">Request an Invitation</h1>
                <form class="form" novalidate @submit.prevent="requestAccess">
                    <div class="field" :class="{ invalid: requestEmail !== '' && !valid.check(rules.user.email, requestEmail) }">
                        <label for="email">Email</label>
                        <input id="email" type="email" spellcheck="false" v-model="requestEmail">
                    </div>
                    <div class="field">
                        <label for="message">Message</label>
                        <textarea id="message" rows="4" v-bind="rules.registration.requestMessage.html" v-model="requestMessage"></textarea>
                    </div>
                    <div class="row g-2 mt-4">
                        <ButtonSpinner type="button" class="success f-1" :loading="submitting" @click="requestAccess">
                            <i class="fa-solid fa-paper-plane"></i>
                            Submit
                        </ButtonSpinner>
                        <button type="button" class="danger" @click="navigateTo('/feed')">
                            <i class="fa-solid fa-ban"></i>
                            Cancel
                        </button>
                    </div>
                </form>
            </div>
        </template>
    </article>
</template>

<style scoped lang="scss">
article {
    @include fit-width(30rem, 1rem);
}
</style>