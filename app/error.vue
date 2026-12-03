<script setup>
defineProps(['error'])

const router = useRouter()
const settings = useSettings()

let complain = ref(false)
</script>

<template>
    <article class="error">
        <section class="details box column inline p-6">
            <div class="column g-2 mb-5">
                <h1>ERR: {{ error.statusCode }}</h1>
                <p>{{ error.message }}</p>
                <p v-if="error.data?.message">{{ error.data.message }}</p>
            </div>
            <div class="row g-2">
                <button class="success" @click="() => { clearError(); router.back(); }">
                    <i class="fa-solid fa-hand-point-left"></i>
                    <span>Go Back</span>
                </button>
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
    background-color: var(--secondary-1);

    
    section.details {
        @include fit-width(25rem, 1rem);
        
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