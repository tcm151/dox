<script setup lang="ts">
import type { AppSettings } from "@@/shared/types"
import { useSetupWizard, type WizardContentSettings, type WizardProfileId } from "@@/app/utils/wizard"

const hints = useHints()
const events = useEvents()
const session = getSession()
const settings = useSettings()
const wizard = useSetupWizard()
const route = useRoute()

const visible = ref(false)
const saving = ref(false)

const selectedProfileId = ref<WizardProfileId>("classic-forum")
const currentStep = ref(0)
const steps = [
    { title: "Profile" },
    { title: "Details" },
    { title: "Content" },
    { title: "Access" },
    { title: "Payments" },
    { title: "Review" },
] as const

const originalSettings = ref<AppSettings>(structuredClone(toRaw(settings.app)))
const draftSettings = ref<AppSettings>(structuredClone(toRaw(originalSettings.value)))
const selectedProfile = computed(() => wizard.getProfile(selectedProfileId.value))
const contentSettings = computed<WizardContentSettings>(() => ({
    posts: draftSettings.value.posts.enabled,
    threads: draftSettings.value.threads.enabled,
    links: draftSettings.value.links.enabled,
    galleries: draftSettings.value.media.gallery.enabled,
    recordings: draftSettings.value.media.audio.enabled,
    video: draftSettings.value.media.video.enabled,
    polls: draftSettings.value.polls.enabled,
}))

const preview = computed(() => wizard.getChanges(originalSettings.value, draftSettings.value))

function selectProfile(profileId: WizardProfileId) {
    const currentDraft = toRaw(draftSettings.value)
    const nextDraft = structuredClone(toRaw(originalSettings.value))
    if (!originalSettings.value.admin.setup) {
        disablePaymentFeatures(nextDraft)
    }
    nextDraft.tokens.enabled = currentDraft.tokens.enabled
    nextDraft.media.tokens.enabled = currentDraft.media.tokens.enabled
    nextDraft.payments.store.enabled = currentDraft.payments.store.enabled
    nextDraft.payments.checkout.enabled = currentDraft.payments.checkout.enabled
    nextDraft.payments.subscriptions.enabled = currentDraft.payments.subscriptions.enabled
    draftSettings.value = nextDraft
    selectedProfileId.value = profileId
    wizard.applyProfile(draftSettings.value, profileId)
}

function disablePaymentFeatures(settings: AppSettings) {
    settings.tokens.enabled = false
    settings.media.tokens.enabled = false
    settings.payments.store.enabled = false
    settings.payments.checkout.enabled = false
    settings.payments.subscriptions.enabled = false
}

function setContentType(key: keyof WizardContentSettings, enabled: boolean) {
    wizard.setContentType(draftSettings.value, key, enabled)
}

function resetTutorial() {
    originalSettings.value = structuredClone(toRaw(settings.app))
    draftSettings.value = structuredClone(toRaw(originalSettings.value))
    if (!settings.app.admin.setup) {
        disablePaymentFeatures(draftSettings.value)
    }
    currentStep.value = 0
    selectProfile("classic-forum")
}

watch(
    () => [hasRole(session.user, "admin"), settings.app.admin.setup] as const,
    ([isAdmin, setupComplete]) => {
        const shouldShow = isAdmin && !setupComplete
        if (shouldShow && !visible.value) resetTutorial()
        visible.value = shouldShow
    },
    { immediate: true },
)

events.subscribe(Trigger.openAdminSetup, () => {
    if (!hasRole(session.user, "admin")) return
    resetTutorial()
    visible.value = true
})

watch(() => draftSettings.value.tokens.enabled, (enabled) => {
    if (!enabled) draftSettings.value.media.tokens.enabled = false
})

watch(() => draftSettings.value.payments.store.enabled, (enabled) => {
    if (!enabled) draftSettings.value.payments.checkout.enabled = false
})

function nextStep() {
    if (currentStep.value < steps.length - 1) currentStep.value++
}

function previousStep() {
    if (currentStep.value > 0) currentStep.value--
}

function stateLabel(value: unknown): string {
    if (typeof value === "boolean") return value ? "On" : "Off"
    if (value === undefined) return "undefined"
    if (typeof value === "string") {
        switch (value) {
            case "public": return "Public"
            case "request": return "Request"
            case "invite": return "Invite"
            default: return value || "(empty)"
        }
    }
    return JSON.stringify(value) ?? String(value)
}

async function saveSetup(save: () => Promise<void>, successMessage: string) {
    try {
        saving.value = true
        await save()
        visible.value = false
        hints.addSuccess(successMessage)
    }
    catch (error: unknown) {
        hints.addHttpError(error, "Unable to save admin setup.")
    }
    finally {
        saving.value = false
    }
}

async function skipSetup() {
    await saveSetup(() => settings.completeSetup(), "Setup skipped. You can reopen it from Admin settings.")
}

async function applyProfile() {
    const updatedSettings = wizard.completeWizard(toRaw(draftSettings.value))
    const save = () => saveSetup(async () => {
        await settings.update(updatedSettings)
        if (settings.showPublicationHome && !settings.showPublicationFeed && /^\/feeds?(?:\/|$)/.test(route.path)) {
            await navigateTo("/")
        }
    }, "Setup profile saved.")

    if (draftSettings.value.admin.access.private && !originalSettings.value.admin.access.private) {
        events.publish(Trigger.showPopup, {
            title: "Confirm Private Access",
            message: "Only signed-in users will be able to view community pages and content. This can prevent visitors and search engines from seeing the site. Existing registration rules still determine who can join.",
            accept: save,
        })
        return
    }

    await save()
}
</script>

<template>
    <Window v-if="visible" title="Setup Community" icon="fa-solid fa-wand-magic-sparkles" width="48rem" height="40rem" @close="skipSetup">
        <div class="admin-setup column f-1">
            <ol class="steps row around wrap" aria-label="Setup progress">
                <li v-for="(step, index) in steps" :key="step.title" class="clickable" :aria-current="currentStep === index ? 'step' : undefined" @click="currentStep = index">
                    <span :class="{ selected: currentStep === index }">{{ index + 1 }}. {{ step.title }}</span>
                </li>
            </ol>
            <Transition name="slide" mode="out-in">
                <section :key="currentStep" class="setup-slide column g-3 f-1 my-4 px-2" aria-live="polite">
                    <template v-if="currentStep === 0">
                        <h2>Choose a Starting Profile</h2>
                        <label v-for="profile in wizard.profiles" :key="profile.id" class="profile box column g-2 p-3" :class="{ selected: selectedProfileId === profile.id }">
                            <span class="row inline g-2">
                                <input :checked="selectedProfileId === profile.id" type="radio" name="admin-setup-profile" :value="profile.id" @change="selectProfile(profile.id)">
                                <strong>{{ profile.name }}</strong>
                            </span>
                            <span>{{ profile.description }}</span>
                        </label>
                    </template>

                    <template v-else-if="currentStep === 1">
                        <h2>{{ selectedProfile.name }}</h2>
                        <p>{{ selectedProfile.description }}</p>
                        <div class="content">
                            <ul class="column g-1 my-0">
                                <li v-for="detail in selectedProfile.details" :key="detail">
                                    {{ detail }}
                                </li>
                            </ul>
                        </div>
                    </template>

                    <template v-else-if="currentStep === 2">
                        <h2>Content</h2>
                        <div class="column g-2" aria-label="Content submission types">
                            <div v-for="contentType in wizard.contentTypes" :key="contentType.key" class="field row">
                                <div class="column f-1">
                                    <label>{{ contentType.label }}</label>
                                    <span class="tip">{{ contentType.description }}</span>
                                </div>
                                <Toggle :enabled="contentSettings[contentType.key]" :ariaLabel="`Enable ${contentType.label}`" @update:enabled="setContentType(contentType.key, $event)" />
                            </div>
                        </div>
                        <h2>Voting</h2>
                        <div class="field row">
                            <div class="column f-1">
                                <label>Allow Voting</label>
                                <span class="tip">Allow users to vote on community content.</span>
                            </div>
                            <Toggle v-model:enabled="draftSettings.voting.enabled" ariaLabel="Enable voting" />
                        </div>
                        <div v-if="draftSettings.voting.enabled" class="field row">
                            <div class="column f-1">
                                <label>Misleading Votes</label>
                                <span class="tip">Allow users to mark content as misleading.</span>
                            </div>
                            <Toggle v-model:enabled="draftSettings.voting.misleading" ariaLabel="Enable misleading votes" />
                        </div>
                    </template>

                    <template v-else-if="currentStep === 3">
                        <h2>Access and Registration</h2>
                        <div class="field row">
                            <div class="column g-1 f-1">
                                <label for="setup-registration-mode">Registration</label>
                                <span class="tip">Public allows anyone to sign up. Request lets people ask to join, and invite requires an explicit code.</span>
                            </div>
                            <select id="setup-registration-mode" class="px-2 py-1" v-model="draftSettings.admin.registration.mode">
                                <option value="public">Public</option>
                                <option value="request">Request</option>
                                <option value="invite">Invite</option>
                            </select>
                        </div>
                        <div class="field row">
                            <div class="column f-1">
                                <label>Private Access</label>
                                <span class="tip">Require an account to view community pages and content. Enabling will also hide it from visitors and search engines.</span>
                            </div>
                            <Toggle v-model:enabled="draftSettings.admin.access.private" ariaLabel="Enable private access" />
                        </div>
                    </template>

                    <template v-else-if="currentStep === 4">
                        <h2>Store & Payments</h2>
                        <div class="field row">
                            <div class="column f-1">
                                <label>Purchases</label>
                                <span class="tip">Enables the purchases of tokens and/or memberships.</span>
                            </div>
                            <Toggle v-model:enabled="draftSettings.payments.store.enabled" ariaLabel="Enable Store" />
                        </div>
                        <div class="field row">
                            <div class="column f-1">
                                <label>Tokens</label>
                                <span class="tip">Tokens can support awards and media uploads.</span>
                            </div>
                            <Toggle v-model:enabled="draftSettings.tokens.enabled" ariaLabel="Enable token economy" />
                        </div>
                        <div v-if="draftSettings.tokens.enabled" class="field row">
                            <div class="column f-1">
                                <label>Charge for Media Uploads</label>
                                <span class="tip">When enabled, media uploads require spending tokens to cover storage costs.</span>
                            </div>
                            <Toggle v-model:enabled="draftSettings.media.tokens.enabled" ariaLabel="Charge tokens for media uploads" />
                        </div>
                        <div class="field row">
                            <div class="column f-1">
                                <label>Memberships</label>
                                <span class="tip">Allow purchasing subscriptions through the Store.</span>
                            </div>
                            <Toggle v-model:enabled="draftSettings.payments.subscriptions.enabled" ariaLabel="Enable membership offers" />
                        </div>
                    </template>

                    <template v-else>
                        <h2>Review Changes</h2>
                        <ul v-if="preview.length" class="column g-1">
                            <li v-for="change in preview" :key="change.path">{{ change.label }}: {{ stateLabel(change.before) }} -> {{ stateLabel(change.value) }}</li>
                        </ul>
                        <p v-else>
                            No settings need to change. Finishing will only mark setup as complete.
                        </p>
                        <p class="tip">
                            Existing content is preserved. Your selections are saved together only when you finish.
                        </p>
                    </template>
                </section>
            </Transition>
            <footer class="row wrap between g-2">
                <button type="button" class="secondary" :disabled="saving || currentStep === 0" @click="previousStep">
                    <i class="fa-solid fa-arrow-left"></i>
                    <span>Back</span>
                </button>
                <button v-if="currentStep < steps.length - 1" type="button" class="primary" :disabled="saving" @click="nextStep">
                    <i class="fa-solid fa-arrow-right"></i>
                    <span>Next</span>
                </button>
                <ButtonSpinner v-else class="primary" :loading="saving" @click="applyProfile">
                    Apply and Finish
                </ButtonSpinner>
            </footer>
        </div>
    </Window>
</template>

<style scoped lang="scss">
.admin-setup {
    .steps {
        padding: 0;
        padding-bottom: 1rem;
        border-bottom: 1px solid var(--light-3);
        list-style: none;
        flex-wrap: wrap;

        li span {
            color: var(--secondary);
        }

        li span.selected {
            color: var(--primary);
            font-weight: var(--fw-bold);
        }
    }

    .profile {
        cursor: pointer;
        border: 1px solid var(--light-3);

        &.selected {
            border-color: var(--primary);
        }
    }

    .slide-enter-active,
    .slide-leave-active {
        transition: opacity var(--motion-duration-quick) var(--motion-easing-standard);
    }

    .slide-enter-from,
    .slide-leave-to {
        opacity: 0;
    }
}

.field span.tip {
    max-width: 35rem;
}
</style>
