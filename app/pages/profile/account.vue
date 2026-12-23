<script setup lang="ts">
import type { Account, Profile } from "@@/shared/types"
import { rules } from "@@/shared/utils/Validator"

const hints = useHints()
const valid = useValidation()
const session = getSession()
const settings = useSettings()
const canChangeUsername = computed(() => settings.app.admin.accounts.usernameChanges)

const { data: account } = await useAuthenticatedDatasource<Account>("/api/profile/account")

// TODO(0183) persist the user display name independently of the username.
const username = ref<string>(session.user.name)
const displayName = ref<string>(session.user.name)
const link = ref(session.user.link ?? "")
const description = ref(session.user.description ?? "")
const usernameTaken = ref<boolean>(false)
const loading = ref<boolean>(false)

function hasDraft(profile: Profile) {
    return username.value !== profile.name || displayName.value !== profile.name
        || link.value !== (profile.link ?? "") || description.value !== (profile.description ?? "")
}

session.trackAccountDraft(() => hasDraft(session.user))
watch([() => session.user, () => session.isAuthenticated], ([profile, authenticated], [previous, wasAuthenticated]) => {
    if (profile.id !== previous.id || authenticated !== wasAuthenticated || !hasDraft(previous)) restoreDraft()
}, { flush: "sync" })

watch(canChangeUsername, enabled => {
    if (!enabled) {
        username.value = session.user.name
        usernameTaken.value = false
    }
})

function validDescription() {
    return valid.check(rules.user.description, description.value)
}

function invalidUsername() {
    return canChangeUsername.value && (usernameTaken.value || !valid.check(rules.user.name, username.value))
}

async function checkUsernameTaken() {
    if (!canChangeUsername.value) return
    const userId = session.user.id
    const requestedName = username.value
    try {
        const taken = await useApi<boolean>("/api/profile/username-taken", { body: { username: requestedName } })
        if (canChangeUsername.value && session.user.id === userId && username.value === requestedName) usernameTaken.value = taken
    }
    catch (error) {
        hints.addHttpError(error, "Unable to check username availability.")
    }
}

async function updateProfile() {
    if (loading.value) return
    if (canChangeUsername.value && usernameTaken.value) {
        hints.addWarning("That username is already taken")
        return
    }
    if (!validDescription()) {
        hints.addWarning(`Description must be ${rules.user.description.maxLength} characters or fewer.`)
        return
    }
    await session.saveAccount(async save => {
        loading.value = true
        let saved = false
        try {
            await useApi("/api/profile/update", {
                headers: save.headers,
                body: {
                    name: canChangeUsername.value ? username.value : session.user.name,
                    link: link.value,
                    description: description.value,
                }
            })
            saved = true
            if (!save.isCurrent()) return
            hints.addSuccess("Updated your profile successfully.")
            await session.refreshProfile()
            if (save.isCurrent()) restoreDraft()
        }
        catch (error) {
            if (saved) {
                hints.addHttpError(error, "Unable to refresh your profile.")
            }
            else {
                hints.addHttpError(error, "Please wait before changing your username again.", [409])
            }
        }
        finally {
            loading.value = false
        }
    })
}

function restoreDraft() {
    username.value = session.user.name
    displayName.value = session.user.name
    link.value = session.user.link ?? ""
    description.value = session.user.description ?? ""
    usernameTaken.value = false
}

async function resetProfile() {
    const userId = session.user.id
    try {
        await session.refreshProfile()
        if (session.isAuthenticated && session.user.id === userId) restoreDraft()
    }
    catch (error) {
        hints.addHttpError(error, "Unable to refresh your profile.")
    }
}

</script>

<template>
    <article class="content-width column g-4 m-4">
        <header class="row wrap inline between g-2">
            <h1>Account</h1>
            <div class="row wrap g-2">
                <ButtonSpinner class="success" :loading="loading" :disabled="!session.isAuthenticated || session.accountBusy" @click="updateProfile">
                    <i class="fa-solid fa-floppy-disk" aria-hidden="true"></i>
                    <span>Update</span>
                </ButtonSpinner>
                <button class="primary" :disabled="!session.isAuthenticated || session.accountBusy" @click="resetProfile">
                    <i class="fa-solid fa-refresh"></i>
                    <span>Cancel</span>
                </button>
            </div>
        </header>
        <section v-if="session.isAuthenticated" class="box column g-4 p-5">
            <ProfilePhotoEditor :key="session.user.id" v-model:photo="session.user.photo" endpoint="/api/profile/photo" :linked="session.user.id" />
            <div class="form">
                <div v-if="account" class="field">
                    <label>Email</label>
                    <input disabled type="text" :value="account.email"/>
                </div>
                <div class="row fill-even g-2">
                    <div class="field" :class="{ invalid: invalidUsername() }">
                        <label for="account-username">Username</label>
                        <input id="account-username" type="text" v-model="username" :disabled="loading || !canChangeUsername" @change="checkUsernameTaken" />
                        <span v-if="!canChangeUsername" class="tip">Username changes are disabled on this site.</span>
                        <span v-else-if="usernameTaken" class="tip">That username has already been taken.</span>
                    </div>
                    <div class="field">
                        <label>Display Name</label>
                        <input type="text" v-model="displayName" :disabled="loading" />
                    </div>
                </div>
                <div class="field">
                    <label>Link</label>
                    <input type="text" v-model="link" :disabled="loading" />
                </div>
                <div class="field" :class="{ invalid: !validDescription() }">
                    <label>Description</label>
                    <MarkdownEditor bounded :rows="6" v-model="description" :disabled="loading" />
                </div>
            </div>
        </section>
    </article>
</template>

<style scoped lang="scss">
textarea {
    resize: none !important;
}

div.profile-picture {
    img {
        border-radius: 0.5rem;
    }
}
</style>