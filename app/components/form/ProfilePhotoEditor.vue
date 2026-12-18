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

async function uploadPhoto(file: File) {
    if (busy.value) return

    const token = session.tokens.access
    const endpoint = props.endpoint
    busy.value = true
    try {
        const image = await images.upload(file)
        if (!image) return
        if (session.tokens.access !== token) {
            hints.addWarning("The active account changed. The uploaded image was not set as a profile photo.")
            return
        }

        try {
            await useApi(endpoint, { method: "PUT", body: { photo: image.id } })
            if (session.tokens.access === token && props.endpoint === endpoint) photo.value = image.id
        }
        catch (error) {
            hints.addHttpError(error, "Unable to update the profile photo.")
            if (session.tokens.access === token) {
                await images.remove(image).catch(error => {
                    hints.addHttpError(error, "Unable to remove the unused upload.")
                })
            }
        }
        if (session.tokens.access === token) {
            await session.refreshTokenBalance().catch(error => hints.addHttpError(error, "Unable to refresh your token balance."))
        }
    }
    finally {
        busy.value = false
    }
}

async function removePhoto() {
    if (busy.value) return

    const token = session.tokens.access
    const endpoint = props.endpoint
    busy.value = true
    try {
        await useApi(`${endpoint}/clear`, { method: "POST" })
        if (session.tokens.access === token && props.endpoint === endpoint) photo.value = undefined
    }
    catch (error) {
        hints.addHttpError(error, "Unable to remove the profile photo.")
    }
    finally {
        busy.value = false
    }
}
</script>

<template>
    <div class="field column g-2">
        <strong>Profile Photo</strong>
        <div class="row wrap inline g-2">
            <ProfilePhoto :photo="photo" />
            <ButtonSpinner type="button" class="primary" :loading="busy" :disabled="busy || !settings.app.media.images.enabled" @click="images.select">
                {{ photo ? "Replace Photo" : "Upload Photo" }}
            </ButtonSpinner>
            <button v-if="photo" type="button" class="danger" :disabled="busy" @click="removePhoto">
                Remove Photo
            </button>
        </div>
        <p class="tip">Profile photos are public. Removing a photo from this profile does not delete the upload.</p>
        <OverlayTransition>
            <MediaUploader v-if="images.files?.length" :media="images.files" :loading="busy" @upload="uploadPhoto" @close="!busy && images.cancel()" />
        </OverlayTransition>
    </div>
</template>
