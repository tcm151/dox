<script setup lang="ts">
import type { AppSettings, ContentTag, TagAction } from "@@/shared/types"
import { rules } from "@@/shared/utils/Validator"

const hints = useHints()
const cache = useCache()
const events = useEvents()
const defaults = useSettings()
const valid = useValidation()

function cloneSettings() {
    const settings = structuredClone(toRaw(defaults.app))
    if (!settings.payments.store.enabled) {
        settings.payments.checkout.enabled = false
    }
    return settings
}

const settings = ref(cloneSettings())
const resetting = ref(false)

function updateHotWindow(event: Event) {
    const input = event.currentTarget
    if (!(input instanceof HTMLInputElement)) return

    settings.value.feeds.hot.window = input.value === "" && !input.validity.badInput ? undefined : input.valueAsNumber
}

function setStoreEnabled(enabled: boolean) {
    settings.value.payments.store.enabled = enabled
    if (!enabled) {
        settings.value.payments.checkout.enabled = false
    }
}

async function refreshSettings() {
    resetting.value = true
    try {
        await defaults.refresh()
        settings.value = cloneSettings()
    }
    finally {
        resetting.value = false
    }
}

const loading = ref<boolean>(false)
function describePaymentChanges(saved: AppSettings, draft: AppSettings): string[] {
    const changes: string[] = []
    if (saved.payments.store.enabled !== draft.payments.store.enabled) {
        changes.push(draft.payments.store.enabled
            ? "Enable the Store and show offers for enabled sales."
            : "Disable the Store, hide offers, and turn off Checkout. Existing payments are not canceled.")
    }
    if (draft.payments.store.enabled && saved.payments.checkout.enabled !== draft.payments.checkout.enabled) {
        changes.push(draft.payments.checkout.enabled
            ? "Allow new Checkouts for available offers."
            : "Stop new purchases without canceling existing payments.")
    }
    if (saved.payments.products.enabled !== draft.payments.products.enabled) {
        changes.push(draft.payments.products.enabled
            ? "Enable token packages when the Store and tokens are on."
            : "Stop new token package sales and hide token package offers.")
    }
    if (saved.payments.subscriptions.enabled !== draft.payments.subscriptions.enabled) {
        changes.push(draft.payments.subscriptions.enabled
            ? "Enable membership offers when the Store is on."
            : "Stop new membership sales and hide membership offers. Outstanding membership obligations can block this change.")
    }
    if (saved.tokens.enabled !== draft.tokens.enabled) {
        changes.push(draft.tokens.enabled
            ? "Enable token use and allow eligible membership stipends."
            : "Disable token use and membership token stipends. Existing wallet balances are kept. Outstanding token purchases can block this change.")
    }
    return changes
}

async function confirmSaveSettings() {
    if (loading.value || resetting.value) return

    const window = settings.value.feeds.hot.window
    if (window !== undefined && !valid.check(rules.settings.hotHours, window)) {
        hints.addError(`Enter a whole number from ${rules.settings.hotHours.min} to ${rules.settings.hotHours.max} for the Hot ranking window, or leave it blank.`)
        return
    }

    const validation = useValidation()
        .match(settings.value.admin.accounts.changeCooldown, rules.settings.changeCooldown, "Username change cooldown")
        .match(settings.value.admin.accounts.sessionDuration, rules.settings.sessionDuration, "Session duration")

    if (!validation.report()) return

    const draft = structuredClone(toRaw(settings.value))
    const changes = describePaymentChanges(defaults.app, draft)
    if (!changes.length) {
        await saveSettings(draft)
        return
    }

    events.publish(Trigger.showPopup, {
        title: "Save Payment Settings?",
        message: changes.join(" "),
        accept: () => saveSettings(draft),
    })
}

async function saveSettings(draft: AppSettings) {
    if (loading.value || resetting.value) return

    try {
        loading.value = true
        await defaults.update(draft)
        settings.value = cloneSettings()
        hints.addSuccess("Settings saved successfully.")
    }
    catch (error: unknown) {
        hints.addHttpError(error, "Unable to save settings.")
    }
    finally {
        loading.value = false
    }
}

function resetAppearanceColors() {
    settings.value.appearance.colors = { ...defaultAppearanceColors }
}

const section = cache.get<string>("settings.lastTab", "feeds")
const settingsSections = [
    { id: "feeds", label: "Feeds" },
    { id: "submissions", label: "Submissions" },
    { id: "appearance", label: "Appearance" },
    { id: "moderation", label: "Moderation" },
    { id: "publishing", label: "Publishing" },
    { id: "payments", label: "Payments" },
    { id: "info", label: "Information" },
    { id: "admin", label: "Admin" },
]
if (!settingsSections.some(tab => tab.id === section.value)) {
    section.value = "feeds"
}

const appearanceColors = [
    { key: "primary", label: "primary" },
    { key: "secondary", label: "secondary" },
    { key: "light", label: "light" },
    { key: "dark", label: "dark" },
    { key: "link", label: "link" },
    { key: "linkAlt", label: "link-alt" },
    { key: "info", label: "info" },
    { key: "infoAlt", label: "info-alt" },
    { key: "success", label: "success" },
    { key: "successAlt", label: "success-alt" },
    { key: "warning", label: "warning" },
    { key: "warningAlt", label: "warning-alt" },
    { key: "danger", label: "danger" },
    { key: "dangerAlt", label: "danger-alt" },
] as const

const existingTopics = await useDatasource<Topic[]>("/api/topic/available")
watch(() => settings.value.topics.restrict, (restrict) => {
    if (restrict && existingTopics.data.value) {
        settings.value.topics.allowed = existingTopics.data.value.map(t => t.id)
    }
})

const topicInput = useTemplateRef("topic")
function addTopic() {
    if (topicInput.value) {
        settings.value.topics.allowed.push(`topic:${topicInput.value.value}`)
        topicInput.value.value = ""
    }
}

async function addExistingTopics() {
    const topics = await useApi<{ id: string, score: number }[]>("/api/topic/available")
    settings.value.topics.allowed = topics.map(t => t.id)
}

function removeTopic(topic: string) {
    if (existingTopics.data.value?.some(t => t.id == topic)) return
    settings.value.topics.allowed = settings.value.topics.allowed.filter(t => t != topic)
}

const slowModeInput = ref<number>()
function addSlowModeInterval() {
    const interval = slowModeInput.value
    if (interval === undefined || !valid.check(rules.settings.slowModeInterval, interval)) return
    if (settings.value.moderation.slowModes.includes(interval)) return

    settings.value.moderation.slowModes = [
        ...settings.value.moderation.slowModes,
        interval,
    ].sort((left, right) => left - right)
    slowModeInput.value = undefined
}

function removeSlowModeInterval(interval: number) {
    settings.value.moderation.slowModes = settings.value.moderation.slowModes
        .filter(value => value !== interval)
}

watch(() => settings.value.posts.enabled, (postsEnabled) => {
    if (!postsEnabled) {
        settings.value.feeds.posts = false
    }
})

watch(() => settings.value.links.enabled, (linksEnabled) => {
    if (!linksEnabled) {
        settings.value.feeds.links = false
    }
})

watch(() => settings.value.threads.enabled, (threadsEnabled) => {
    if (!threadsEnabled) {
        settings.value.feeds.threads = false
    }
})

watch(() => settings.value.media.audio.enabled, (audioEnabled) => {
    if (!audioEnabled) {
        settings.value.feeds.audio = false
    }
})

watch(() => settings.value.media.video.enabled, (videoEnabled) => {
    if (!videoEnabled) {
        settings.value.feeds.video = false
    }
})

watch(() => settings.value.media.images.enabled, (imagesEnabled) => {
    if (!imagesEnabled) {
        settings.value.feeds.images = false
    }
})

watch(() => settings.value.media.gallery.enabled, (galleryEnabled) => {
    if (!galleryEnabled) {
        settings.value.feeds.images = false
    }
})

watch(() => settings.value.polls.enabled, (pollsEnabled) => {
    if (!pollsEnabled) {
        settings.value.feeds.polls = false
    }
})

const tags = ref<{ value: ContentTag; label: string; tip: string }[]>([
    { value: 'spoiler', label: 'Spoilers', tip: "Content that may spoil things." },
    { value: 'nsfw', label: 'NSFW', tip: "Not safe for work; or sexually explicit content." },
])

const visibilityLabels: Record<TagAction, string> = {
    show: "Show",
    mask: "Mask",
    filter: "Hide",
}

</script>


<template>
    <article class="settings-page column g-4 p-4">
        <header class="row between inline">
            <h1>Settings</h1>
            <div class="row g-2">
                <ButtonSpinner class="success f-1" aria-label="Save" :loading="loading" @click="confirmSaveSettings">
                    <i class="fa-solid fa-floppy-disk" aria-hidden="true"></i>
                    <span>Save</span>
                </ButtonSpinner>
                <ButtonSpinner class="primary" :loading="resetting" @click="refreshSettings">
                    <i class="fa-solid fa-rotate" aria-hidden="true"></i>
                    <span>Cancel</span>
                </ButtonSpinner>
            </div>
        </header>
        <section class="settings-panel box row g-6 p-5">
            <nav class="tabs column g-1 pr-6" aria-label="Settings sections">
                <button v-for="tab in settingsSections" :key="tab.id" type="button" :class="[`settings-tab-${tab.id}`, 'clickable', 'py-0', { active: section == tab.id }]" :aria-pressed="section == tab.id" @click="section = tab.id">
                    {{ tab.label }}
                </button>
            </nav>
            <section class="settings-content column f-1 pr-3">
                <section v-if="section == 'appearance'">
                    <div class="field row center">
                        <div class="column f-1">
                            <label for="appearance-mode">default color mode</label>
                            <span class="tip">Choose the mode visitors see unless they select their own.</span>
                        </div>
                        <select id="appearance-mode" class="px-2 py-1" name="appearance.mode" v-model="settings.appearance.mode">
                            <option value="light">Light</option>
                            <option value="dark">Dark</option>
                        </select>
                    </div>
                    <div class="field row center">
                        <div class="column f-1">
                            <label>allow light/dark mode switching</label>
                            <span class="tip">Allow signed-in users to choose their preferred color mode.</span>
                        </div>
                        <Toggle name="appearance.allowModeSwitch" ariaLabel="allow user mode switching"
                            v-model:enabled="settings.appearance.allowModeSwitch"
                        />
                    </div>
                    <hr>
                    <div class="colors row wrap">
                        <div v-for="color in appearanceColors" :key="color.key" class="field">
                            <div class="column f-1">
                                <label :for="`appearance-color-${color.key}`">{{ color.label }}</label>
                            </div>
                            <div class="appearance-color-controls row inline">
                                <input :id="`appearance-color-picker-${color.key}`" class="appearance-color" type="color" :aria-label="`${color.label} color picker`" v-model="settings.appearance.colors[color.key]">
                                <input :id="`appearance-color-${color.key}`" class="appearance-color-hex py-1 px-2" type="text" :name="`appearance.colors.${color.key}`" :aria-label="`${color.label} hex value`" v-bind="rules.settings.appearanceColor.html" spellcheck="false" v-model="settings.appearance.colors[color.key]">
                            </div>
                        </div>
                    </div>
                    <hr>
                    <div class="row inline g-2 mt-3">
                        <button class="secondary" type="button" :disabled="loading || resetting" @click="resetAppearanceColors">
                            <i class="fa-solid fa-rotate-left" aria-hidden="true"></i>
                            <span>Reset</span>
                        </button>
                        <span class="tip">Restores the default color palette. Save to apply.</span>
                    </div>
                </section>
                <section v-if="section == 'feeds'">
                    <div class="field row">
                        <div class="column f-1">
                            <label>search</label>
                            <span class="tip">Allows users to find and search for content.</span>
                        </div>
                        <Toggle name="feeds.search" ariaLabel="search" v-model:enabled="settings.feeds.search" />
                    </div>
                    <hr>
                    <div class="field row">
                        <div class="column f-1">
                            <label>home</label>
                            <span class="tip">Aggregates all content into a single feed.</span>
                        </div>
                        <Toggle name="feeds.discover" ariaLabel="home" v-model:enabled="settings.feeds.discover" />
                    </div>
                    <div v-if="settings.feeds.discover" class="dependent-settings">
                        <div class="field row">
                            <div class="column f-1">
                                <label>user feeds</label>
                                <span class="tip">Allows users to create, manage, and view personal customized feeds.</span>
                            </div>
                            <Toggle name="feeds.saved" ariaLabel="saved feeds" v-model:enabled="settings.feeds.saved" />
                        </div>
                    </div>
                    <hr>
                    <div class="field row">
                        <div class="column f-1">
                            <label for="feeds-hot-window">hot sorting window</label>
                            <span id="feeds-hot-window-tip" class="tip">Shorter windows favor newer content in Hot sorting. From 1 to 720 hours.</span>
                        </div>
                        <input id="feeds-hot-window" class="py-1 px-2" type="number" name="feeds.hot.window" v-bind="rules.settings.hotHours.html" aria-describedby="feeds-hot-window-tip" :value="settings.feeds.hot.window" @input="updateHotWindow">
                    </div>
                    <hr>
                    <div class="field row">
                        <div class="column f-1">
                            <label>topics</label>
                            <span class="tip">Shows the available topics in a dedicated feed.</span>
                        </div>
                        <Toggle name="feeds.topics" ariaLabel="topics" v-model:enabled="settings.feeds.topics" />
                    </div>
                    <div v-if="settings.feeds.topics" class="dependent-settings">
                        <div class="field row">
                            <div class="column f-1">
                                <label>hot activity window</label>
                                <span class="tip">How recently content counts toward a topic's Hot ranking. From 1 to 720 hours.</span>
                            </div>
                            <input class="py-1 px-2" type="number" name="feeds.hot.recency" v-bind="rules.settings.hotHours.html" v-model.number="settings.feeds.hot.recency">
                        </div>
                    </div>
                    <hr>
                    <div v-if="settings.posts.enabled" class="field row">
                        <div class="column f-1">
                            <label>posts</label>
                            <span class="tip">Shows only posts in a dedicated feed.</span>
                        </div>
                        <Toggle name="feeds.posts" ariaLabel="post feed" v-model:enabled="settings.feeds.posts" />
                    </div>
                    <div v-if="settings.threads.enabled" class="field row">
                        <div class="column f-1">
                            <label>threads</label>
                            <span class="tip">Shows only threads in a dedicated feed.</span>
                        </div>
                        <Toggle name="feeds.threads" ariaLabel="thread feed" v-model:enabled="settings.feeds.threads" />
                    </div>
                    <div v-if="settings.links.enabled" class="field row">
                        <div class="column f-1">
                            <label>links</label>
                            <span class="tip">Shows only links in a dedicated feed.</span>
                        </div>
                        <Toggle name="feeds.links" ariaLabel="link feed" v-model:enabled="settings.feeds.links" />
                    </div>
                    <div v-if="settings.polls.enabled" class="field row">
                        <div class="column f-1">
                            <label>polls</label>
                            <span class="tip">Show polls in the main content feed.</span>
                        </div>
                        <Toggle name="feeds.polls" ariaLabel="poll feed" v-model:enabled="settings.feeds.polls" />
                    </div>
                    <div v-if="settings.media.images.enabled && settings.media.gallery.enabled" class="field row">
                        <div class="column f-1">
                            <label>galleries</label>
                            <span class="tip">Show only galleries in a dedicated feed.</span>
                        </div>
                        <Toggle name="feeds.images" ariaLabel="gallery feed" v-model:enabled="settings.feeds.images" />
                    </div>
                    <div v-if="settings.media.audio.enabled" class="field row">
                        <div class="column f-1">
                            <label>recordings</label>
                            <span class="tip">Shows only audio in a dedicated feed.</span>
                        </div>
                        <Toggle name="feeds.audio" ariaLabel="audio feed" v-model:enabled="settings.feeds.audio" />
                    </div>
                    <div v-if="settings.media.video.enabled" class="field row">
                        <div class="column f-1">
                            <label>video feed</label>
                            <span class="tip">Shows only video in a dedicated feed.</span>
                        </div>
                        <Toggle name="feeds.video" ariaLabel="video feed" v-model:enabled="settings.feeds.video" />
                    </div>
                </section>
                <section v-if="section == 'submissions'">
                    <div class="field row">
                        <div class="column f-1">
                            <label>enable posts</label>
                            <span class="tip">Allow users to publish posts.</span>
                        </div>
                        <Toggle name="posts.enabled" ariaLabel="enable posts" v-model:enabled="settings.posts.enabled" />
                    </div>
                    <div v-if="settings.posts.enabled && settings.media.images.enabled" class="dependent-settings">
                        <div class="field row">
                            <div class="column f-1">
                                <label>post attachments</label>
                                <span class="tip">Allow images to be attached to posts.</span>
                            </div>
                            <Toggle name="media.images.attachments.posts" ariaLabel="post attachments" v-model:enabled="settings.media.images.attachments.posts" />
                        </div>
                    </div>
                    <hr>
                    <div class="field row">
                        <div class="column f-1">
                            <label>enable threads</label>
                            <span class="tip">Allow users to publish discussion threads.</span>
                        </div>
                        <Toggle name="threads.enabled" ariaLabel="enable threads" v-model:enabled="settings.threads.enabled" />
                    </div>
                    <div v-if="settings.threads.enabled && settings.media.images.enabled" class="dependent-settings">
                        <div class="field row">
                            <div class="column f-1">
                                <label>thread attachments</label>
                                <span class="tip">Allow images to be attached to threads.</span>
                            </div>
                            <Toggle name="media.images.attachments.threads" ariaLabel="thread attachments" v-model:enabled="settings.media.images.attachments.threads" />
                        </div>
                        <div v-if="settings.media.images.attachments.threads" class="field row">
                            <div class="column f-1">
                                <label for="thread-image-limit">images per thread</label>
                                <span class="tip">Maximum image attachments per thread, from 1 to 10.</span>
                            </div>
                            <input id="thread-image-limit" class="py-1 px-2" type="number" v-bind="rules.settings.threadImageLimit.html" v-model.number="settings.media.images.attachments.threadLimit">
                        </div>
                    </div>
                    <hr>
                    <div class="field row">
                        <div class="column f-1">
                            <label>enable links</label>
                            <span class="tip">Allow users to publish links.</span>
                        </div>
                        <Toggle name="links.enabled" ariaLabel="enable links" v-model:enabled="settings.links.enabled" />
                    </div>
                    <hr>
                    <div class="field row">
                        <div class="column f-1">
                            <label>enable image uploads</label>
                            <span class="tip">Allow users to upload images.</span>
                        </div>
                        <Toggle name="media.images.enabled" ariaLabel="enable image uploads" v-model:enabled="settings.media.images.enabled" />
                    </div>
                    <CollapseTransition>
                        <div v-if="settings.media.images.enabled" class="dependent-settings">
                            <div class="field row">
                                <div class="column f-1">
                                    <label>image upload limit</label>
                                    <span class="tip">The maximum allowed size for each image upload in megabytes.</span>
                                </div>
                                <input class="py-1 px-2" type="number" v-bind="rules.settings.imageUploadLimit.html" step="5" v-model.number="settings.media.images.uploadLimit">
                            </div>
                            <div class="field row">
                                <div class="column f-1">
                                    <label>enable galleries</label>
                                    <span class="tip">Allow users to publish image galleries.</span>
                                </div>
                                <Toggle name="media.gallery.enabled" ariaLabel="enable galleries" v-model:enabled="settings.media.gallery.enabled" />
                            </div>
                        </div>
                    </CollapseTransition>
                    <hr>
                    <div class="field row">
                        <div class="column f-1">
                            <label>enable audio</label>
                            <span class="tip">Allow users to publish audio.</span>
                        </div>
                        <Toggle name="media.audio.enabled" ariaLabel="enable audio" v-model:enabled="settings.media.audio.enabled" />
                    </div>
                    <CollapseTransition>
                        <div v-if="settings.media.audio.enabled" class="dependent-settings">
                            <div class="field row">
                                <div class="column f-1">
                                    <label>audio upload limit</label>
                                    <span class="tip">The maximum allowed size for each audio upload in megabytes.</span>
                                </div>
                                <input class="py-1 px-2" type="number" name="media.audio.uploadLimit" v-bind="rules.settings.audioUploadLimit.html" step="10" v-model.number="settings.media.audio.uploadLimit">
                            </div>
                        </div>
                    </CollapseTransition>
                    <hr>
                    <div class="field row">
                        <div class="column f-1">
                            <label>enable video</label>
                            <span class="tip">Allow users to publish video.</span>
                        </div>
                        <Toggle name="media.video.enabled" ariaLabel="enable video" v-model:enabled="settings.media.video.enabled" />
                    </div>
                    <CollapseTransition>
                        <div v-if="settings.media.video.enabled" class="dependent-settings">
                            <p class="unavailable br-small row inline g-2 p-2 mb-3">
                                <i class="fa-solid fa-triangle-exclamation"></i>
                                <span>Video publishing is unfinished and may be unstable.</span>
                            </p>
                        </div>
                    </CollapseTransition>
                    <hr>
                    <div class="field row">
                        <div class="column f-1">
                            <label>enable polls</label>
                            <span class="tip">Allow users to publish polls.</span>
                        </div>
                        <Toggle name="polls.enabled" ariaLabel="enable polls" v-model:enabled="settings.polls.enabled" />
                    </div>
                    <CollapseTransition>
                        <div v-if="settings.polls.enabled" class="dependent-settings">
                            <p class="unavailable br-small row inline g-2 p-2 mb-3">
                                <i class="fa-solid fa-triangle-exclamation"></i>
                                <span>Poll publishing is unfinished and may be unstable.</span>
                            </p>
                        </div>
                    </CollapseTransition>
                </section>
                <section v-if="section == 'moderation'">
                    <div class="field row">
                        <div class="column f-1">
                            <label>enable voting</label>
                            <span class="tip">Allows users to vote on content.</span>
                        </div>
                        <Toggle name="voting.enabled" ariaLabel="enable voting" v-model:enabled="settings.voting.enabled" />
                    </div>
                    <CollapseTransition>
                        <div v-if="settings.voting.enabled" class="dependent-settings">
                            <div class="field row">
                                <div class="column f-1">
                                    <label>show misleading</label>
                                    <span class="tip">Allows misleading vote option, marginally affects score.</span>
                                </div>
                                <Toggle name="voting.misleading" ariaLabel="misleading votes" v-model:enabled="settings.voting.misleading" />
                            </div>
                            <div class="field row">
                                <div class="column f-1">
                                    <label>show negative</label>
                                    <span class="tip">Allows negative vote option, negatively affects score.</span>
                                </div>
                                <Toggle name="voting.negative" ariaLabel="negative votes" v-model:enabled="settings.voting.negative" />
                            </div>
                        </div>
                    </CollapseTransition>
                    <hr>
                    <div class="field row">
                        <div class="column f-1">
                            <label>moderators per topic</label>
                            <span class="tip">Users may request moderation while the topic has fewer assigned moderators.</span>
                        </div>
                        <input class="py-1 px-2" type="number" name="moderation.perTopic" v-bind="rules.settings.moderatorsPerTopic.html" v-model="settings.moderation.perTopic">
                    </div>
                    <div class="field row">
                        <div class="column f-1">
                            <label>moderation request threshold</label>
                            <span class="tip">The number of approvals needed to approve/deny a request.</span>
                        </div>
                        <input class="py-1 px-2" type="number" name="moderation.threshold" v-bind="rules.settings.moderatorThreshold.html" v-model="settings.moderation.threshold">
                    </div>
                    <hr>
                    <div class="field row">
                        <div class="column f-1">
                            <label>topics per submission</label>
                            <span class="tip">The maximum number of allowed topics, between 1 and 5.</span>
                        </div>
                        <input class="py-1 px-2" type="number" name="topics.perSubmission" v-bind="rules.settings.topicsPerSubmission.html" v-model="settings.topics.perSubmission">
                    </div>
                    <div class="field row">
                        <div class="column f-1">
                            <label>restrict topics</label>
                            <span class="tip">Allows only established topics, can define topics if enabled.</span>
                        </div>
                        <Toggle name="topics.restrict" ariaLabel="restrict topics" v-model:enabled="settings.topics.restrict" />
                    </div>
                    <CollapseTransition>
                        <div v-if="settings.topics.restrict">
                            <div class="field row g-2">
                                <button class="small" @click="addExistingTopics">
                                    <i class="fa-solid fa-plus"></i>
                                </button>
                                <input class="f-1 px-2 py-1" name="topics.allowed" ref="topic" @keyup.enter="addTopic">
                            </div>
                            <template v-if="settings.topics.allowed.length > 0">
                                <div class="field">
                                    <div class="row wrap g-1">
                                        <template v-for="topic in settings.topics.allowed" :key="topic">
                                            <Tag class="f-1 b-half" type="link" :label="extractId(topic)" @click="removeTopic(topic)" />
                                        </template>
                                    </div>
                                </div>
                            </template>
                        </div>
                    </CollapseTransition>
                    <hr>
                    <div v-for="tag in tags" :key="tag.value" class="field row">
                        <div class="column f-1">
                            <label>{{ tag.label }}</label>
                            <span class="tip">{{ tag.tip ?? "" }}</span>
                        </div>
                        <select class="px-2 py-1" :name="`content.visibility.${tag.value}`" v-model="settings.content.visibility[tag.value]">
                            <option v-for="mode in rules.content.tagAction.values" :key="mode" :value="mode">
                                {{ visibilityLabels[mode] }}
                            </option>
                        </select>
                    </div>
                    <hr>
                    <div class="field row">
                        <div class="column f-1">
                            <label>slow mode</label>
                            <span class="tip">The frequency in which submissions are allowed on slowed content (seconds).</span>
                            <div v-if="settings.moderation.slowModes.length" class="row wrap g-1 mt-2">
                                <template v-for="interval in settings.moderation.slowModes" :key="interval">
                                    <Tag class="clickable" type="link" :label="`${interval}s`" @click="removeSlowModeInterval(interval)" />
                                </template>
                            </div>
                        </div>
                        <div class="row g-2">
                            <input class="clean py-1 px-2" type="number" name="moderation.slowModes" v-bind="rules.settings.slowModeInterval.html" v-model.number="slowModeInput" @keyup.enter="addSlowModeInterval">
                        </div>
                    </div>
                </section>
                <section v-if="section == 'publishing'">
                    <div class="field row">
                        <div class="column f-1">
                            <label>enable publication</label>
                            <span class="tip">Allows for the operation of a digital publication like a blog or a newsletter.</span>
                        </div>
                        <Toggle name="publications.enabled" ariaLabel="enable publications" v-model:enabled="settings.publications.enabled" />
                    </div>
                    <div v-if="settings.publications.enabled">
                        <div class="field row">
                            <div class="column f-1">
                                <label>homepage</label>
                                <span class="tip">Shows the editorial homepage at the site root.</span>
                            </div>
                            <Toggle name="publications.home" ariaLabel="publication homepage" v-model:enabled="settings.publications.home" />
                        </div>
                        <div class="field row">
                            <div class="column f-1">
                                <label>contributors</label>
                                <span class="tip">Allows for multiple authors to submit content for the publication.</span>
                            </div>
                            <Toggle name="publications.contributors" ariaLabel="allow contributors" v-model:enabled="settings.publications.contributors" />
                        </div>
                        <div class="field row">
                            <div class="column f-1">
                                <label>show feeds</label>
                                <span class="tip">Group publication content into feeds. Configure in Feeds.</span>
                            </div>
                            <Toggle name="publications.feed" ariaLabel="classic feed in publication mode" v-model:enabled="settings.publications.feed" />
                        </div>
                        <div class="field row">
                            <div class="column f-1">
                                <label>community threads</label>
                                <span class="tip">Lets members create discussion threads separately from publication content.</span>
                            </div>
                            <Toggle name="publications.threads.enabled" ariaLabel="allow community threads" v-model:enabled="settings.publications.threads.enabled" />
                        </div>
                    </div>
                </section>
                <section v-if="section == 'payments'">
                    <div class="field row">
                        <div class="column f-1">
                            <label>enable tokens</label>
                            <span class="tip">Tokens can be used for uploading media or giving awards. When disabled, paid memberships do not grant token stipends.</span>
                        </div>
                        <Toggle name="tokens.enabled" ariaLabel="enable token economy" v-model:enabled="settings.tokens.enabled" />
                    </div>
                    <div v-if="settings.tokens.enabled" class="field row dependent-settings">
                        <div class="column f-1">
                            <label>use for media uploads</label>
                            <span class="tip">When enabled, media uploads require spending tokens to cover storage costs.</span>
                        </div>
                        <Toggle name="media.tokens.enabled" ariaLabel="charge for media uploads" v-model:enabled="settings.media.tokens.enabled" />
                    </div>
                    <hr>
                    <div class="field row">
                        <div class="column f-1">
                            <label>enable store</label>
                            <span class="tip">Enables the store, which allows for purchases of tokens, subscriptions, and billing.</span>
                        </div>
                        <Toggle name="payments.store.enabled" ariaLabel="enable Store" :enabled="settings.payments.store.enabled" @update:enabled="setStoreEnabled" />
                    </div>
                    <div v-if="settings.payments.store.enabled" class="field row">
                        <div class="column f-1">
                            <label>allow purchases</label>
                            <span class="tip">Can be disabled to prevent new purchases from being made.</span>
                        </div>
                        <Toggle name="payments.checkout.enabled" ariaLabel="enable checkout" v-model:enabled="settings.payments.checkout.enabled" />
                    </div>
                    <CollapseTransition>
                        <div v-if="settings.payments.store.enabled">
                            <hr>
                            <div v-if="settings.tokens.enabled" class="field row">
                                <div class="column f-1">
                                    <label>token packages</label>
                                    <span class="tip">Allows one-time purchase of tokens, which are used for various actions.</span>
                                </div>
                                <Toggle name="payments.products.enabled" ariaLabel="enable token product sales" v-model:enabled="settings.payments.products.enabled" />
                            </div>
                            <div class="field row">
                                <div class="column f-1">
                                    <label>subscriptions</label>
                                    <span class="tip">Allows subscriptions to be purchased. Token stipends are granted only while tokens are enabled.</span>
                                </div>
                                <Toggle name="payments.subscriptions.enabled" ariaLabel="enable subscriptions" v-model:enabled="settings.payments.subscriptions.enabled" />
                            </div>
                        </div>
                    </CollapseTransition>
                </section>
                <section v-if="section == 'info'">
                    <MarkdownEditor
                        class="f-1"
                        bounded
                        label="app summary"
                        tip="Displayed on the about page to tell users about this site."
                        :rows="12"
                        v-model="settings.about.summary"
                    />
                </section>
                <section v-if="section == 'admin'">
                    <div class="field row">
                        <div class="column f-1">
                            <label>setup wizard</label>
                            <span class="tip">Review or change the settings profile and optional site capabilities.</span>
                        </div>
                        <button type="button" class="secondary" @click="events.publish(Trigger.openAdminSetup)">
                            Open
                        </button>
                    </div>
                    <hr>
                    <div class="field row">
                        <div class="column f-1">
                            <label>private access</label>
                            <span class="tip">Require registration and login to view community pages and content.</span>
                        </div>
                        <Toggle name="admin.access.private" ariaLabel="require sign-in to access site content" v-model:enabled="settings.admin.access.private" />
                    </div>
                    <div class="field row">
                        <div class="column f-1">
                            <label for="admin-registration-mode">registration mode</label>
                            <span class="tip">Public allows anyone to sign up; request lets people ask to join, and invite requires an explicit code.</span>
                        </div>
                        <select id="admin-registration-mode" class="px-2 py-1" name="admin.registration.mode" v-model="settings.admin.registration.mode">
                            <option value="public">Public</option>
                            <option value="request">Request</option>
                            <option value="invite">Invite</option>
                        </select>
                    </div>
                    <CollapseTransition>
                        <div v-if="settings.admin.registration.mode === 'invite'" class="dependent-settings">
                            <div class="field row">
                                <div class="column f-1">
                                    <label for="admin-registration-invite-expiry">invite expiry</label>
                                    <span class="tip">Optional duration such as 30d. Leave blank for no expiry.</span>
                                </div>
                                <input id="admin-registration-invite-expiry" class="py-1 px-2" type="text" name="admin.registration.inviteExpiry" v-bind="rules.registration.inviteExpiry.html" v-model="settings.admin.registration.inviteExpiry">
                            </div>
                        </div>
                    </CollapseTransition>
                    <div class="field row">
                        <div class="column f-1">
                            <label>username changes</label>
                            <span class="tip">Allow users to change their usernames.</span>
                        </div>
                        <Toggle name="admin.accounts.usernameChanges" ariaLabel="allow username changes" v-model:enabled="settings.admin.accounts.usernameChanges" />
                    </div>
                    <CollapseTransition>
                        <div v-if="settings.admin.accounts.usernameChanges" class="dependent-settings">
                            <div class="field row">
                                <div class="column f-1">
                                    <label for="admin-change-cooldown">change cooldown</label>
                                    <span class="tip" id="admin-change-cooldown-tip">Enforces a cooldown duration for username changes from 1h to 1y.</span>
                                </div>
                                <input id="admin-change-cooldown" class="py-1 px-2" type="text" name="admin.accounts.changeCooldown" aria-describedby="admin-change-cooldown-tip" v-model="settings.admin.accounts.changeCooldown">
                            </div>
                        </div>
                    </CollapseTransition>
                    <div class="field row">
                        <div class="column f-1">
                            <label for="admin-session-duration">session duration</label>
                            <span class="tip" id="admin-session-duration-tip">How long an authenticated session lasts without expiring. Enter a duration from 1d to 30d.</span>
                        </div>
                        <input id="admin-session-duration" class="py-1 px-2" type="text" name="admin.accounts.sessionDuration" aria-describedby="admin-session-duration-tip" v-model="settings.admin.accounts.sessionDuration">
                    </div>
                    <hr>
                    <div class="field">
                        <label>support email</label>
                        <input type="email" name="email.support" v-model="settings.email.support">
                    </div>
                    <div class="field">
                        <label>additional contact emails</label>
                        <textarea rows="2" name="email.additional" v-model="settings.email.additional"></textarea>
                        <span class="tip">Multiple emails can be included, separated by ;</span>
                    </div>
                    <div class="field row">
                        <div class="column f-1">
                            <label>daily email limit</label>
                            <span class="tip">A daily limit for the total number of emails that can be sent.</span>
                        </div>
                        <input class="py-1 px-2" type="number" name="email.spool.dailyLimit" v-bind="rules.settings.emailDailyLimit.html" step="100" v-model.number="settings.email.spool.dailyLimit">
                    </div>
                    <div class="field row">
                        <div class="column f-1">
                            <label>batch limit</label>
                            <span class="tip">The maximum number of emails per batch.</span>
                        </div>
                        <input class="py-1 px-2" type="number" name="email.spool.batchLimit" v-bind="rules.settings.emailBatchLimit.html" step="10" v-model.number="settings.email.spool.batchLimit">
                    </div>
                    <div class="field row">
                        <div class="column f-1">
                            <label>maximum retries</label>
                            <span class="tip">Retry count is in addition to the initial delivery attempt.</span>
                        </div>
                        <input class="py-1 px-2" type="number" name="email.spool.maxRetries" v-bind="rules.settings.emailMaxRetries.html" v-model.number="settings.email.spool.maxRetries">
                    </div>
                    <hr>
                    <div class="field row">
                        <div class="column f-1">
                            <label>enable feedback</label>
                            <span class="tip">Allow users to send feedback to site administrators.</span>
                        </div>
                        <Toggle name="misc.feedback.enabled" ariaLabel="enable feedback" v-model:enabled="settings.misc.feedback.enabled" />
                    </div>
                    <CollapseTransition>
                        <div v-if="settings.misc.feedback.enabled" class="dependent-settings">
                            <div class="field row">
                                <div class="column f-1">
                                    <label>allow anonymous</label>
                                    <span class="tip">Allow feedback submissions without an authenticated account.</span>
                                </div>
                                <Toggle name="misc.feedback.allowAnonymous" ariaLabel="allow anonymous feedback" v-model:enabled="settings.misc.feedback.allowAnonymous" />
                            </div>
                        </div>
                    </CollapseTransition>
                </section>
            </section>
        </section>
    </article>
</template>

<style scoped lang="scss">
article.settings-page {
    height: 100%;
    min-height: 0;
    overflow: hidden;
    box-sizing: border-box;
}

section.settings-panel {
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;
}

section.settings-content {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;

    > section, div.markdown-editor {
        height: stretch;
    }

    .colors {
        gap: 0 1rem;
    }
}

.dependent-settings {
    margin-left: 1rem;
}

nav.tabs {
    border-right: 2px solid var(--light-2);

    button {
        padding: 0.5rem 0;
        color: inherit;
        font-size: 1.17em;
        text-align: left;
        background-color: transparent;
    }

    button:hover, button.active {
        color: var(--info);
        background-color: transparent;
    }
}

@media (max-width: $bp-mobile) {
    section.settings-panel {
        flex-direction: column;
        gap: 1rem !important;
    }

    nav.tabs {
        padding-right: 0 !important;
        flex-flow: row wrap;
        border-right: 0;
        border-bottom: 2px solid var(--light-2);
        padding-right: 0;
        padding-bottom: 0.5rem;
    }
}

div.field {
    margin-bottom: 0.75rem;

    label {
        margin-right: 1rem;
    }
    input#admin-registration-invite-expiry {
        width: stretch;
        max-width: 5rem;
        text-align: center;
    }
    input[type="number"], input[type="text"] {
        width: stretch;
        max-width: 4rem;
        text-align: center;
    }
    .appearance-color-controls {
        box-sizing: border-box;
        height: 2rem;
        border: 2px solid var(--light-1);
        border-radius: 0.25rem;
        overflow: hidden;
    }
    .appearance-color-controls:hover {
        border-color: var(--link);
    }
    .appearance-color-controls:focus-within {
        border-color: var(--link);
    }
    input.appearance-color {
        width: 6rem;
        height: 100%;
        padding: 0;
        appearance: none;
        border: 0;
        border-radius: 0;
        outline: none;
        background: transparent;
        cursor: pointer;
    }
    input.appearance-color::-webkit-color-swatch-wrapper {
        padding: 0;
    }
    input.appearance-color::-webkit-color-swatch {
        border: 0;
        border-radius: 0;
    }
    input.appearance-color::-moz-color-swatch {
        border: 0;
        border-radius: 0;
    }
    input.appearance-color-hex {
        width: 6rem;
        height: 100%;
        border: 0;
        border-radius: 0;
        outline: none;
        box-sizing: border-box;
        font-family: "Source Code Pro", monospace;
    }
    select {
        width: 8rem;
        text-align: center;
    }
}

p.unavailable {
    font-size: 0.8rem;
}
</style>