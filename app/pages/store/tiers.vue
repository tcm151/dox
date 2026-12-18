<script setup lang="ts">
import type { SubscriptionTier } from "@@/shared/types"
import type { SubscriptionTierDraftInput } from "@@/shared/types/requests"
import { rules } from "@@/shared/utils/Validator"

const valid = useValidation()
const hints = useHints()
const { data: tiers, pending, error, refresh } = await useAuthenticatedDatasource<SubscriptionTier[]>("/api/admin/subscription/tier")
const nextLevel = computed(() => (tiers.value ?? []).reduce((level, tier) => Math.max(level, tier.level), 0) + 1)
const tiersStatus = computed(() => {
    if (pending.value) return { message: "Loading subscription tiers...", color: "info", role: "status" }
    if (error.value) return { message: "Unable to load subscription tiers.", color: "danger", role: "alert" }
    if (!tiers.value?.length) return { message: "No subscription tiers have been created.", color: "empty-state", role: "status" }
})
const form = reactive({
    name: "",
    level: nextLevel.value,
})
const saving = ref(false)

async function createTier() {
    if (saving.value) return

    const draft: SubscriptionTierDraftInput = {
        name: form.name.trim(),
        level: form.level,
    }

    if (!draft.name) {
        hints.addWarning("Enter a tier name.")
        return
    }
    if (!valid.check(rules.tier.level, draft.level)) {
        hints.addWarning("Tier level must be a positive whole number.")
        return
    }

    saving.value = true
    try {
        await useApi<SubscriptionTier>("/api/admin/subscription/tier/create", {
            method: "POST",
            body: draft,
        })
        await refresh()
        form.name = ""
        form.level = nextLevel.value
        hints.addSuccess("Subscription tier created.")
    }
    catch (error) {
        hints.addError("Unable to create the subscription tier.", error)
    }
    finally {
        saving.value = false
    }
}
</script>

<template>
    <article class="content-width column g-2 p-4">
        <header class="row wrap inline between g-2">
           <NuxtLink class="button primary" to="/store/products">
                <i class="fa-solid fa-arrow-left" aria-hidden="true"></i>
                <span>Back</span>
            </NuxtLink>
            <div class="row g-2">
                <!-- <NuxtLink class="secondary button" to="/store/products">
                    <i class="fa-solid fa-box-open" aria-hidden="true"></i>
                    <span>Products</span>
                </NuxtLink> -->
                <ButtonSpinner class="primary" :loading="pending" @click="refresh()">
                    <i class="fa-solid fa-rotate" aria-hidden="true"></i>
                    <span>Refresh</span>
                </ButtonSpinner>
            </div>
        </header>
        <form class="box column g-2 p-4" @submit.prevent="createTier">
            <h2>Create Tier</h2>
            <label class="field g-1">
                <span>Name</span>
                <input v-model="form.name" type="text" v-bind="rules.tier.name.html" required>
            </label>
            <label class="field g-1">
                <span>Level</span>
                <input v-model.number="form.level" type="number" v-bind="rules.tier.level.html" required>
                <span class="tip">Higher levels include access to lower-level content.</span>
            </label>
            <ButtonSpinner class="primary" type="submit" :loading="saving" :disabled="saving">
                <i class="fa-solid fa-plus" aria-hidden="true"></i>
                <span>Save</span>
            </ButtonSpinner>
        </form>
        <StatusBanner v-if="tiersStatus" :status="tiersStatus" class="p-3" />
        <ul v-else class="box column g-2 p-3" aria-label="Subscription tiers">
            <li v-for="tier in tiers" :key="tier.id" class="row wrap inline between g-2">
                <strong>{{ tier.name }}</strong>
                <Tag type="info" :label="`Level ${tier.level}`" />
            </li>
        </ul>
    </article>
</template>
