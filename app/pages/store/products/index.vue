<script setup lang="ts">
import type { Product } from "@@/shared/types/payments"

const { data: products, pending, error, refresh } = await useAuthenticatedDatasource<Product[]>("/api/admin/products")
const productsStatus = computed(() => {
    if (pending.value) return { message: "Loading products...", color: "info", role: "status" }
    if (error.value) return { message: "Unable to load products.", color: "danger", role: "alert" }
    if (!products.value?.length) return { message: "No products have been created.", color: "empty-state", role: "status" }
})

function statusColor(product: Product) {
    if (product.status === 'active') return 'success'
    if (product.status === 'draft') return 'warning'
    return 'danger'
}
</script>

<template>
    <article class="content-width column g-2 p-4">
        <header class="row wrap inline between">
            <h1>Products</h1>
            <div class="row g-2">
                <NuxtLink class="secondary button" to="/store/tiers">
                    <i class="fa-solid fa-layer-group" aria-hidden="true"></i>
                    <span>Manage Tiers</span>
                </NuxtLink>
                <NuxtLink class="primary button" to="/store/products/editor">
                    <i class="fa-solid fa-plus" aria-hidden="true"></i>
                    <span>New Product</span>
                </NuxtLink>
                <ButtonSpinner class="primary" :loading="pending" @click="refresh()">
                    <i class="fa-solid fa-rotate" aria-hidden="true"></i>
                    <!-- <span>Refresh</span> -->
                </ButtonSpinner>
            </div>
        </header>
        <StatusBanner v-if="productsStatus" :status="productsStatus" class="p-4" />
        <ul v-else-if="products?.length" class="box column g-2 p-4" aria-label="Products">
            <li v-for="product in products" :key="product.id" class="row g-1 f-1">
                <Tag class="secondary capitalize fw-thick f-1 b-0" :to="`/store/products/editor?id=${product.id}`" :label="`${product.name} ${product.type}`" />
                <!-- <Tag class="secondary f-1 b-0" :label="`v${product.version}-${product.key}`" /> -->
                <Tag class="capitalize" :class="statusColor(product)" width="6rem" :label="product.status" />
            </li>
        </ul>
    </article>
</template>
