<script setup lang="ts">
import type { NuxtError } from "#app"

const props = defineProps<{ error: NuxtError }>()
const settings = useSettings()
const status = computed(() => props.error.status ?? props.error.statusCode ?? 500)
const isNotFound = computed(() => status.value === 404)
const title = computed(() => isNotFound.value ? "Page Not Found" : "Unable to Load This Page")
const complain = ref(false)

if (import.meta.server && !import.meta.dev) {
    const nuxtApp = useNuxtApp()
    nuxtApp.hook("app:rendered", () => {
        // Keep server diagnostics out of the browser's hydration payload as well as the page.
        nuxtApp.payload.error = createError({ status: status.value, statusText: title.value })
    })
}
</script>

<template>
    <article class="error">
        <section class="details box column inline p-6">
            <div class="column g-2 mb-5">
                <h1>{{ title }}</h1>
                <p v-if="isNotFound">The page may have moved or been removed.</p>
                <p v-else>Try again or return Home.</p>
            </div>
            <div class="row wrap center g-2">
                <NuxtLink to="/feed" class="button success">Home</NuxtLink>
                <button v-if="settings.app.misc.feedback.enabled" class="danger" @click="complain = true">
                    <i class="fa-solid fa-keyboard"></i>
                    <span>Complain</span>
                </button>
            </div>
        </section>
        <OverlayTransition>
            <Window v-if="complain" title="Submit Feedback" icon="fa-solid fa-keyboard" width="40rem" @close="complain = false">
                <section class="p-2">
                    <Feedback placeholder="Tell us what happened..." @submit="clearError({ redirect: '/feed' })" />
                </section>
            </Window>
        </OverlayTransition>
    </article>
</template>

<style scoped lang="scss">
article.error {
    height: 100%;
    display: grid;
    place-items: center;
    background-color: var(--light-1);

    
    section.details {
        @include fit-width(30rem, 1rem);
        
        div {
            text-align: center;

            h1 {
                font-size: 2.5rem;
                line-height: 2.5rem;
            }
        }
    }
}
</style>