<script setup lang="ts">
import { getSafeReturnPath } from "@@/shared/utils/returnTo"

definePageMeta({
    layout: "middle",
})

const config = useRuntimeConfig()

const route = useRoute()
const login = useLogin()
const session = getSession()
const settings = useSettings()

const returnTo = computed(() => getSafeReturnPath(route.query.returnTo))
const registrationLabel = computed(() => {
    switch (settings.app.admin.registration.mode) {
        case "request":
            return "Request Access"
        case "invite":
            return "Invite Required"
        default:
            return "Register"
    }
})

if (session.isAuthenticated) {
    await navigateTo(returnTo.value)
}

watch(() => session.isAuthenticated, isAuthenticated => {
    if (isAuthenticated) void navigateTo(returnTo.value)
})

</script>

<template>
    <article class="m-4">
        <div class="box column g-4 f-1 p-5">
            <header class="row wrap inline between g-2">
                <h1>Welcome to {{ config.public.site.title }}</h1>
            </header>
            <p>This community is only available to registered users. Login or follow the registration option configured for this site.</p>
            <div class="row wrap g-2">
                <ButtonSpinner class="primary f-2 b-0" @click="login.open()">
                    <i class="fa-solid fa-right-to-bracket" aria-hidden="true"></i>
                    <span>Login</span>
                </ButtonSpinner>
                <NuxtLink class="button f-1 b-0" :to="`/register?returnTo=${encodeURIComponent(returnTo)}`">
                    <i class="fa-solid fa-user-plus" aria-hidden="true"></i>
                    <span>{{ registrationLabel }}</span>
                </NuxtLink>
            </div>
            <!-- <nav class="row fill g-2" aria-label="Public information">
                <NuxtLink class="button" to="/about">About</NuxtLink>
                <NuxtLink class="button" to="/contact">Support</NuxtLink>
            </nav> -->
        </div>
    </article>
</template>

<style scoped lang="scss">
article {
    @include fit-width(30rem, 1rem);
}
</style>