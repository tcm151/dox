<script setup lang="ts">
const props = defineProps<{
    endpoint: string
}>()

const photo = defineModel<string>("photo")
const hints = useHints()
const session = getSession()
const settings = useSettings()
const images = useImageUploader({ multiple: false })
const busy = ref(false)

session.trackAccountDraft(() => !busy.value && !!images.files?.length)
watch([() => session.tokens.access, () => session.isAuthenticated], () => images.cancel(), { flush: "sync" })

async function uploadPhoto(file: File) {
    const endpoint = props.endpoint
    await session.saveAccount(async save => {
        busy.value = true
        try {
            const image = await images.upload(file, save.headers)
            if (!image) return

            try {
                await useApi(endpoint, { method: "PUT", headers: save.headers, body: { photo: image.id } })
                if (save.isCurrent() && props.endpoint === endpoint) photo.value = image.id
            }
            catch (error) {
                hints.addHttpError(error, "Unable to update the profile photo.")
                await images.remove(image, save.headers).catch(error => {
                    hints.addHttpError(error, "Unable to remove the unused upload.")
                })
            }
        }
        finally {
            busy.value = false
        }
    })
}

async function removePhoto() {
    const endpoint = props.endpoint
    await session.saveAccount(async save => {
        busy.value = true
        try {
            await useApi(`${endpoint}/clear`, { method: "POST", headers: save.headers })
            if (save.isCurrent() && props.endpoint === endpoint) photo.value = undefined
        }
        catch (error) {
            hints.addHttpError(error, "Unable to remove the profile photo.")
        }
        finally {
            busy.value = false
        }
    })
}
</script>

<template>
    <div class="field column g-2">
        <strong>Profile Photo</strong>
        <div class="row wrap inline g-2">
            <ProfilePhoto :photo="photo" />
            <ButtonSpinner type="button" class="primary" :loading="busy" :disabled="session.accountBusy || !settings.app.media.images.enabled" @click="images.select">
                {{ photo ? "Replace Photo" : "Upload Photo" }}
            </ButtonSpinner>
            <button v-if="photo" type="button" class="danger" :disabled="session.accountBusy" @click="removePhoto">
                Remove Photo
            </button>
        </div>
        <p class="tip">Profile photos are public. Removing a photo from this profile does not delete the upload.</p>
        <OverlayTransition>
            <MediaUploader v-if="images.files?.length" :media="images.files" :loading="busy" @upload="uploadPhoto" @close="!busy && images.cancel()" />
        </OverlayTransition>
    </div>
</template>
