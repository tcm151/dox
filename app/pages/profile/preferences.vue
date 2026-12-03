<script setup lang="ts">
const hints = useHints()
const userSettings = useUserSettings()
const appSettings = useSettings()

async function savePreferences() {
    try {
        if (!await userSettings.save()) return
        hints.addSuccess("Preferences saved successfully.")
    }
    catch (error: any) {
        hints.addError("Failed to save preferences.", error)
    }
}

async function resetPreferences() {
    await userSettings.refresh()
}
</script>


<template>
    <article class="content-width column g-4 p-4">
        <header class="row wrap inline between g-2">
            <h1>Preferences</h1>
            <div class="row wrap g-2">
                <ButtonSpinner class="success" aria-label="Save" :loading="userSettings.pending" :disabled="userSettings.pending" @click="savePreferences">
                    <i class="fa-solid fa-floppy-disk" aria-hidden="true"></i>
                    <span>Save</span>
                </ButtonSpinner>
                <button class="primary" aria-label="Cancel" :disabled="userSettings.loading || userSettings.saving" @click="resetPreferences">
                    <i class="fa-solid fa-rotate" aria-hidden="true"></i>
                    <span>Cancel</span>
                </button>
            </div>
        </header>
        <p v-if="userSettings.loadError" class="negative" role="alert">
            Failed to load preferences. Use Cancel to try again.
        </p>
        <section class="box column p-5">
            <div v-if="appSettings.app.appearance.allowModeSwitch" class="field row center py-2">
                <div class="column f-1">
                    <label for="ui-color-mode">color mode</label>
                    <span class="tip">Use the site default or choose light or dark mode.</span>
                </div>
                <select id="ui-color-mode" class="px-2 py-1" name="ui.colorMode" v-model="userSettings.preferences.ui.colorMode" :disabled="userSettings.pending">
                    <option value="default">Site default</option>
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                </select>
            </div>
            <div class="field row center py-2">
                <div class="column f-1">
                    <label>enable animations</label>
                    <span class="tip">Animate interactive elements when hovered.</span>
                </div>
                <Toggle name="ui.hoverAnimations" aria-label="enable animations"
                    :disabled="userSettings.pending"
                    v-model:enabled="userSettings.preferences.ui.hoverAnimations"
                />
            </div>
            <div class="field row center">
                <div class="column f-1">
                    <label for="ui-hint-duration">hint duration</label>
                    <span class="tip">How long status hints remain visible (milliseconds).</span>
                </div>
                <input id="ui-hint-duration" type="number" class="px-2 py-1" name="ui.hintDuration" size="4" step="1000" v-model="userSettings.preferences.ui.hintDuration" :disabled="userSettings.pending">
            </div>
            <hr>
            <div class="field row center py-2">
                <div class="column f-1">
                    <label>in app notifications</label>
                    <span class="tip">Receive notifications in the app.</span>
                </div>
                <Toggle name="notifications.inApp" aria-label="in app notifications"
                    v-model:enabled="userSettings.preferences.notifications.inApp"
                    :disabled="userSettings.pending"
                />
            </div>
            <div class="field row center py-2">
                <div class="column f-1">
                    <label>email notifications</label>
                    <span class="tip">Receive notifications by email.</span>
                </div>
                <Toggle name="notifications.email" aria-label="email notifications"
                    v-model:enabled="userSettings.preferences.notifications.email"
                    :disabled="userSettings.pending"
                />
            </div>
            <hr>
            <div class="field row center py-2">
                <div class="column f-1">
                    <label for="feed-type">home feed</label>
                    <span class="tip">Choose which feed opens on Home by default.</span>
                </div>
                <select id="feed-type" class="px-2 py-1" name="feed.type" v-model="userSettings.preferences.feed.type" :disabled="userSettings.pending">
                    <option value="popular">Popular</option>
                    <option value="following">Following</option>
                    <option value="mutuals">Mutuals</option>
                </select>
            </div>
            <div class="field row center py-2">
                <div class="column f-1">
                    <label for="feed-sort">feed sorting</label>
                    <span class="tip">Choose the default sorting for feeds.</span>
                </div>
                <select id="feed-sort" class="px-2 py-1" name="feed.sort" v-model="userSettings.preferences.feed.sort" :disabled="userSettings.pending">
                    <option value="new">New</option>
                    <option value="hot">Hot</option>
                    <option value="top">Top</option>
                </select>
            </div>
            <div class="field row center py-2">
                <div class="column f-1">
                    <label for="comment-sort">comment sorting</label>
                    <span class="tip">Choose the default sorting for comments.</span>
                </div>
                <select id="comment-sort" class="px-2 py-1" name="comments.sort" v-model="userSettings.preferences.comments.sort" :disabled="userSettings.pending">
                    <option value="new">New</option>
                    <option value="hot">Hot</option>
                    <option value="top">Top</option>
                </select>
            </div>
        </section>
    </article>
</template>

<style scoped lang="scss">
section {
    input, select {
        box-sizing: border-box;
        max-width: 10rem;
        width: 100%;
    }
}

hr {
    margin-inline: 0;
}
</style>