<script setup lang="ts">
import type { Product } from "@@/shared/types/payments"

const { data: products, pending, error, refresh } = await useAuthenticatedDatasource<Product[]>("/api/admin/products")
const productsStatus = computed(() => {
    if (pending.value) return { message: "Loading products...", color: "info", role: "status" }
    if (error.value) return { message: "Unable to load products.", color: "danger", role: "alert" }
    if (!products.value?.length) return { message: "No products have been created.", color: "empty-state", role: "status" }
})
</script>

<template>
    <article class="content-width column g-2 p-4">
        <header class="row wrap inline between g-2">
            <h1>Products</h1>
            <div class="row g-2">
                <ButtonSpinner class="primary" :loading="pending" @click="refresh()">
                    <i class="fa-solid fa-rotate" aria-hidden="true"></i>
                    <span>Refresh</span>
                </ButtonSpinner>
                <NuxtLink class="primary button" to="/store/products/editor">
                    <i class="fa-solid fa-plus" aria-hidden="true"></i>
                    <span>New Product</span>
                </NuxtLink>
            </div>
        </header>
        <StatusBanner v-if="productsStatus" :status="productsStatus" class="p-4" />
        <ul v-else-if="products?.length" class="box column g-2 p-4" aria-label="Products">
            <li v-for="product in products" :key="product.id" class="column f-1">
                <NuxtLink class="button secondary text center row p-3" :to="{ path: '/store/products/editor', query: { id: product.id } }">
                    <strong class="f-2 b-0">{{ product.name }}</strong>
                    <span class="f-2 b-0">{{ product.key }}</span>
                    <span class="f-1 b-0">v{{ product.version }}</span>
                    <span class="f-1 b-0">{{ product.type }}</span>
                    <span class="f-1 b-0">{{ product.status }}</span>
                </NuxtLink>
            </li>
        </ul>
        <p class="box info p-4">
            New products are drafts. Only active token packages and membership offers are currently purchasable; other product types remain catalog-only until their fulfillment workflows are implemented. Membership checkout is test-mode-only and does not grant benefits.
        </p>
    </article>
</template>
