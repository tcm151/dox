<script setup lang="ts">
import type { Registration } from "@@/shared/types"

const hints = useHints()

const email = ref("")
const showInvite = ref(false)

const { data: registrations, pending, refresh } = await useDatasource<Registration[]>("/api/admin/registration")

function status(registration: Registration) {
    if (registration.status === "invited" && registration.expired) {
        return "expired"
    }
    return registration.status
}

type RegistrationFilter = "all" | Registration["status"] | "expired"
const registrationFilters: { value: RegistrationFilter, label: string }[] = [
    { value: "all", label: "All" },
    { value: "pending", label: "Pending" },
    { value: "invited", label: "Invited" },
    { value: "expired", label: "Expired" },
    { value: "redeemed", label: "Redeemed" },
    { value: "rejected", label: "Rejected" },
    { value: "revoked", label: "Revoked" },
]
const registrationFilter = ref<RegistrationFilter>("all")
const filteredRegistrations = computed(() => {
    return (registrations.value ?? []).filter(registration =>
        registrationFilter.value === "all" || status(registration) === registrationFilter.value,
    )
})

const issuing = ref(false)
async function issueInvite() {
    try {
        issuing.value = true
        await useApi("/api/admin/registration/invite", {
            body: { email: email.value },
        })
        email.value = ""
        hints.addSuccess("Invitation email sent.")
        await refresh()
    }
    catch (error: any) {
        hints.addError(error.message, error)
    }
    finally {
        issuing.value = false
    }
}

const activeRegistration = ref<string | undefined>()
async function updateRegistration(registration: Registration, action: "approve" | "reject" | "revoke") {
    try {
        activeRegistration.value = registration.id
        await useApi(`/api/admin/registration/${extractId(registration.id)}/${action}`, {
            method: "POST",
        })
        if (action === "approve") {
            hints.addSuccess("Invitation email sent.")
        }
        else if (action === "reject") {
            hints.addSuccess("Registration request rejected.")
        }
        else {
            hints.addSuccess("Invitation revoked.")
        }
        await refresh()
    }
    catch (error: any) {
        hints.addError(error.message, error)
    }
    finally {
        activeRegistration.value = undefined
    }
}
</script>

<template>
    <article class="content-width column g-3 p-4">
        <header class="row wrap inline between g-2">
            <h1>Registration</h1>
            <div class="row g-2">
                <ButtonSpinner class="success" type="button" :aria-expanded="showInvite" aria-controls="invite-form" @click="showInvite = !showInvite">
                    <i class="fa-solid" :class="showInvite ? 'fa-xmark' : 'fa-user-plus'"></i>
                    <span>{{ showInvite ? "Hide Invite" : "Send Invite" }}</span>
                </ButtonSpinner>
                <ButtonSpinner class="primary" :loading="pending" @click="refresh()">
                    <i class="fa-solid fa-rotate"></i>
                    <span>Refresh</span>
                </ButtonSpinner>
            </div>
        </header>
        <nav v-if="registrations?.length" class="row wrap g-2">
            <button v-for="filter in registrationFilters" :key="filter.value" type="button" class="f-1 b-0" :class="{ selected: registrationFilter === filter.value }" @click="registrationFilter = filter.value">
                {{ filter.label }}
            </button>
        </nav>
        <form id="invite-form" v-show="showInvite" class="box field row g-2 p-3" @submit.prevent="issueInvite">
            <input id="email" class="f-1" type="email" required spellcheck="false" placeholder="Email" v-model="email">
            <ButtonSpinner class="success" :loading="issuing">
                <i class="fa-solid fa-paper-plane"></i>
                <span>Send</span>
            </ButtonSpinner>
        </form>
        <ul v-if="filteredRegistrations.length" class="column g-2">
            <li v-for="registration in filteredRegistrations" :key="registration.id">
                <article class="box column g-1 p-3">
                    <div class="row wrap inline g-1">
                        <Tag class="f-1 b-0 capitalize" type="link" :label="status(registration)" />
                        <Tag class="text truncate f-2 b-0" type="link" :label="registration.email" />
                        <Tag type="info" icon="fa-stopwatch" :label="formatDate(registration.createdAt)" :title="formatAs('datetime', registration.createdAt)" />
                        <Tag v-if="registration.expiresAt" type="warning" icon="fa-hourglass-end" :label="formatDate(registration.expiresAt)" :title="formatAs('datetime', registration.expiresAt)" />
                        <Tag v-if="registration.redeemedAt" type="positive" icon="fa-check" :label="formatDate(registration.redeemedAt)" :title="formatAs('datetime', registration.redeemedAt)" />
                    </div>
                    <blockquote v-if="registration.message">
                        {{ registration.message }}
                    </blockquote>
                    <div class="row fill g-1">
                        <template v-if="registration.status === 'pending'">
                            <ButtonSpinner class="small" :loading="activeRegistration === registration.id" @click="updateRegistration(registration, 'approve')">
                                <i class="fa-solid fa-check"></i>
                                <span>Approve</span>
                            </ButtonSpinner>
                            <ButtonSpinner class="small" :loading="activeRegistration === registration.id" @click="updateRegistration(registration, 'reject')">
                                <i class="fa-solid fa-ban"></i>
                                <span>Reject</span>
                            </ButtonSpinner>
                        </template>
                        <ButtonSpinner v-else-if="registration.status === 'invited'" class="small" :loading="activeRegistration === registration.id" @click="updateRegistration(registration, 'revoke')">
                            <i class="fa-solid fa-ban"></i>
                            <span>Revoke</span>
                        </ButtonSpinner>
                    </div>
                </article>
            </li>
        </ul>
        <section v-else-if="registrations" class="box empty-state" aria-live="polite">
            <p v-if="registrations.length === 0">No registration requests or invitations.</p>
            <p v-else>No registrations match this filter.</p>
        </section>
    </article>
</template>
