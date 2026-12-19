<script setup lang="ts">
import type { Product } from "@@/shared/types/payments"
import type { SubscriptionTier } from "@@/shared/types"
import type { ProductDraftInput } from "@@/shared/types/requests"
import { rules } from "@@/shared/utils/Validator"

const valid = useValidation()

const productTypes = [
    { value: "tokens", label: "Tokens" },
    { value: "membership", label: "Membership" },
] as const

type ProductEditorType = typeof productTypes[number]["value"]

function isSupportedProductType(type: string): type is ProductEditorType {
    return productTypes.some(option => option.value === type)
}

const hints = useHints()
const events = useEvents()
const route = useRoute()
const { data: products, pending, error, refresh } = await useAuthenticatedDatasource<Product[]>("/api/admin/products")
const { data: tiers, pending: tiersPending, error: tiersError } = await useAuthenticatedDatasource<SubscriptionTier[]>("/api/admin/subscription/tier")

const selectedProduct = computed(() => {
    const productId = route.query.id
    if (typeof productId !== "string") return undefined
    return products.value?.find(product => product.id === productId)
})

const creating = computed(() => route.query.id === undefined)
const productStatus = computed(() => {
    if (pending.value) return { message: "Loading products...", color: "info", role: "status" }
    if (error.value) return { message: "Unable to load products.", color: "danger", role: "alert" }
    if (!creating.value && !selectedProduct.value) return { message: "Product not found.", color: "danger", role: "alert" }
})
const busy = ref(false)

const form = reactive({
    type: "tokens",
    key: "",
    name: "1,024 tokens",
    price: "5.00",
    tokens: 1024,
    interval: "month" as NonNullable<ProductDraftInput["billing"]["interval"]>,
    tier: "",
})
const supportedType = computed(() => isSupportedProductType(form.type))

const canEdit = computed(() => creating.value || selectedProduct.value?.status === "draft")

function formatPrice(price: number): string {
    const whole = Math.floor(price / 100)
    const fraction = String(price % 100).padStart(2, "0")
    return `${whole}.${fraction}`
}

function parsePrice(value: string): number | undefined {
    const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(value.trim())
    if (!match) return undefined

    const price = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"))
    return Number.isSafeInteger(price) ? price : undefined
}

function normalizePrice() {
    const price = parsePrice(form.price)
    if (price !== undefined) form.price = formatPrice(price)
}

function loadProduct(product: Product) {
    form.type = product.type
    form.key = product.key
    form.name = product.name
    form.price = formatPrice(product.price)
    form.tokens = typeof product.fulfillment.tokens === "number" ? product.fulfillment.tokens : 1024
    form.interval = product.billing.interval ?? "month"
    form.tier = product.fulfillment.tier ?? ""
}

function resetForm() {
    form.type = "tokens"
    form.key = ""
    form.name = ""
    form.price = "5.00"
    form.tokens = 1024
    form.interval = "month"
    form.tier = ""
}

watch([selectedProduct, creating], ([product, isCreating]) => {
    if (product) loadProduct(product)
    else if (isCreating) resetForm()
}, { immediate: true })

function getDraft(): ProductDraftInput | undefined {
    if (!isSupportedProductType(form.type)) {
        hints.addWarning("Choose a supported product type.")
        return undefined
    }

    const price = parsePrice(form.price)
    if (price === undefined) {
        hints.addWarning("Price must be a non-negative amount with no more than two decimal places.")
        return undefined
    }

    if (form.type === "tokens" && !valid.check(rules.product.tokens, form.tokens)) {
        hints.addWarning(`Token amount must be between ${rules.product.tokens.min} and ${rules.product.tokens.max}.`)
        return undefined
    }
    if (form.type === "membership" && !tiers.value?.some(tier => tier.id === form.tier)) {
        hints.addWarning("Choose an available subscription tier.")
        return undefined
    }

    const billing: ProductDraftInput["billing"] = form.type === "tokens"
        ? { mode: "payment" }
        : { mode: "subscription", interval: form.interval }
    const fulfillment = form.type === "tokens"
        ? { tokens: form.tokens }
        : { tier: form.tier }

    return {
        type: form.type,
        key: form.key,
        name: form.name,
        price,
        billing,
        fulfillment,
    }
}

async function saveDraft() {
    const draft = getDraft()
    if (!draft || busy.value || (!creating.value && !selectedProduct.value)) return

    busy.value = true
    try {
        const path = selectedProduct.value
            ? `/api/admin/products/${extractId(selectedProduct.value.id)}/update`
            : "/api/admin/products/create"
        const product = await useApi<Product>(path, { body: draft })
        await refresh()
        await navigateTo({ path: "/store/products/editor", query: { id: product.id } })
        hints.addSuccess("Product draft saved.")
    }
    catch (error) {
        hints.addError("Unable to save the product draft.", error)
    }
    finally {
        busy.value = false
    }
}

async function createVersion() {
    if (!selectedProduct.value || busy.value) return

    busy.value = true
    try {
        const product = await useApi<Product>(`/api/admin/products/${extractId(selectedProduct.value.id)}/version`)
        await refresh()
        await navigateTo({ path: "/store/products/editor", query: { id: product.id } })
        hints.addSuccess("New product draft created.")
    }
    catch (error) {
        hints.addError("Unable to create a new product version.", error)
    }
    finally {
        busy.value = false
    }
}

function confirmPublishDraft() {
    const product = selectedProduct.value
    if (busy.value || product?.status !== "draft") return

    events.publish(Trigger.showPopup, {
        title: "Publish Product Version?",
        message: `Make ${product.name} (v${product.version}) the active version. This archives any previous active version. Existing Checkouts keep their original terms. Unsaved edits are not included.`,
        accept: () => publishDraft(product.id),
    })
}

async function publishDraft(productId: Product["id"]) {
    if (busy.value || selectedProduct.value?.id !== productId) return

    busy.value = true
    try {
        await useApi<Product>(`/api/admin/products/${extractId(productId)}/publish`)
        await refresh()
        hints.addSuccess("Product version published.")
    }
    catch (error) {
        hints.addError("Unable to publish the product version.", error)
    }
    finally {
        busy.value = false
    }
}

function confirmArchiveProduct() {
    const product = selectedProduct.value
    if (busy.value || !product || product.status === "archived") return

    const effect = product.status === "draft"
        ? "An archived version can no longer be edited or published. If it has become active, archiving it will also remove the offer."
        : "This removes the offer from new purchases."
    events.publish(Trigger.showPopup, {
        title: "Archive Product Version?",
        message: `Archive ${product.name} (v${product.version})? ${effect} Existing Checkouts keep their original terms.`,
        accept: () => archiveProduct(product.id),
    })
}

async function archiveProduct(productId: Product["id"]) {
    if (busy.value || selectedProduct.value?.id !== productId) return

    busy.value = true
    try {
        await useApi<Product>(`/api/admin/products/${extractId(productId)}/archive`)
        await refresh()
        hints.addSuccess("Product archived.")
    }
    catch (error) {
        hints.addError("Unable to archive the product.", error)
    }
    finally {
        busy.value = false
    }
}
</script>

<template>
    <article class="product-editor content-width column g-2 p-4">
        <header class="row wrap inline between g-2">
            <NuxtLink class="button primary" to="/store/products">
                <i class="fa-solid fa-arrow-left" aria-hidden="true"></i>
                <span>Back</span>
            </NuxtLink>
            <div class="row wrap g-2">
                <ButtonSpinner v-if="selectedProduct && selectedProduct.status === 'draft'" class="success" :loading="busy" :disabled="busy" @click="confirmPublishDraft">
                    <i class="fa-solid fa-circle-check" aria-hidden="true"></i>
                    <span>Publish</span>
                </ButtonSpinner>
                <button v-if="selectedProduct && selectedProduct.status !== 'archived'" class="negative" type="button" :disabled="busy" @click="confirmArchiveProduct">
                    <i class="fa-solid fa-box-archive" aria-hidden="true"></i>
                    <span>Archive</span>
                </button>
                <button v-if="selectedProduct && selectedProduct.status !== 'draft' && selectedProduct.status !== 'archived'" class="secondary" type="button" :disabled="busy" @click="createVersion">
                    <i class="fa-solid fa-code-branch" aria-hidden="true"></i>
                    <span>New Version</span>
                </button>
                <ButtonSpinner v-if="!productStatus && canEdit" class="primary" type="submit" form="product-editor-form" :loading="busy" :disabled="busy || !supportedType || (form.type === 'membership' && (!form.tier || tiersPending || !!tiersError))">
                    <i class="fa-solid fa-floppy-disk" aria-hidden="true"></i>
                    <span>Save</span>
                </ButtonSpinner>
            </div>
        </header>
        <StatusBanner v-if="productStatus" :status="productStatus" class="p-4" />
        <form v-else id="product-editor-form" class="box column g-2 p-4" @submit.prevent="saveDraft">
            <div class="row inline between">
                <h1 class="text.break">{{ creating ? "Create Product" : selectedProduct?.name ?? "Product Editor" }}</h1>
                <p v-if="selectedProduct" class="text.break">
                    {{ selectedProduct.key }} v{{ selectedProduct.version }} · {{ selectedProduct.status }}
                </p>
            </div>
            <p v-if="!supportedType" class="box warning p-2" role="status">
                This product type does not have an editor yet and cannot be changed here.
            </p>
            <fieldset class="column g-4" :disabled="!canEdit || !supportedType || busy">
                <label class="field g-1">
                    <span>Name</span>
                    <input v-model="form.name" type="text" v-bind="rules.product.name.html" required>
                </label>
                <div class="row fill-even g-2">
                    <label class="field g-1">
                        <span>Type</span>
                        <select v-model="form.type" required>
                            <option v-for="type in productTypes" :key="type.value" :value="type.value">{{ type.label }}</option>
                            <option v-if="!supportedType" :value="form.type" disabled>Unsupported type: {{ form.type }}</option>
                        </select>
                    </label>
                    <label class="field g-1">
                        <span>ID</span>
                        <input v-model="form.key" type="text" v-bind="rules.product.key.html" required :disabled="!creating">
                        <span class="tip">This cannot be changed once created.</span>
                    </label>
                </div>
                <label class="field g-1">
                    <span>Price</span>
                    <input v-model="form.price" type="text" inputmode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" maxlength="18" placeholder="5.00" required @blur="normalizePrice">
                    <span class="tip">Enter an amount with up to two decimal places (e.g. 5.00).</span>
                </label>
                <label v-if="form.type === 'tokens'" class="field g-1">
                    <span>Token amount</span>
                    <input v-model.number="form.tokens" type="number" v-bind="rules.product.tokens.html" required>
                </label>
                <template v-else-if="form.type === 'membership'">
                    <p v-if="tiersPending" class="box info p-2" role="status">
                        Loading subscription tiers...
                    </p>
                    <p v-else-if="tiersError" class="box danger p-2" role="alert">
                        Subscription tier selection is unavailable; membership Products cannot be saved.
                    </p>
                    <p v-else-if="!tiers?.length" class="box empty-state p-2" role="status">
                        Create a subscription tier before adding a membership Product.
                        <NuxtLink class="button secondary small" to="/store/tiers">Manage Tiers</NuxtLink>
                    </p>
                    <label class="field g-1">
                        <span>Tier</span>
                        <select v-model="form.tier" required :disabled="!canEdit || busy || tiersPending || !!tiersError">
                            <option value="" disabled>Select a tier</option>
                            <option v-for="tier in tiers" :key="tier.id" :value="tier.id">
                                {{ tier.name }}
                            </option>
                        </select>
                    </label>
                    <label class="field g-1">
                        <span>Billing Interval</span>
                        <select v-model="form.interval">
                            <option value="week">Weekly</option>
                            <option value="month">Monthly</option>
                            <option value="year">Yearly</option>
                        </select>
                    </label>
                </template>
            </fieldset>
        </form>
    </article>
</template>
