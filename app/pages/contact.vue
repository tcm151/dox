<script setup lang="ts">
const settings = useSettings()

const emails = computed(() => [
    settings.app.email.support,
    ...settings.app.email.additional.split(";"),
].map(email => email.trim()).filter(Boolean))
</script>

<template>
    <article class="column m-4">
        <section class="box column g-4 p-5">
            <div>
                <h1>Contact</h1>
                <ul class="content">
                    <li v-if="emails.length === 0" class="mb-2">
                        No contact emails have been configured yet.
                    </li>
                    <li v-for="(email, index) in emails" :key="index" class="mb-2">
                        <a :href="`mailto:${email}`">
                            {{ email }}
                        </a>
                    </li>
                </ul>

            </div>
            <div v-if="settings.app.misc.feedback.enabled">
                <h1 class="mb-3">Feedback</h1>
                <Feedback placeholder="Let us know what you think..."/>
            </div>
        </section>
    </article>
</template>

<style scoped lang="scss">
article.column {
    @include fit-width (40rem, 1rem);
}

ul {
    margin-left: -1rem;
}
</style>