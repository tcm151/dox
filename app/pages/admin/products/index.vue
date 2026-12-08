<script setup lang="ts">
import type { Product } from "@@/shared/types/payments"

const { data: products, pending, error, refresh } = await useAuthenticatedDatasource<Product[]>("/api/admin/products")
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
                <NuxtLink class="primary row inline g-1 p-2 br-small" to="/admin/products/editor">
                    <i class="fa-solid fa-plus" aria-hidden="true"></i>
                    <span>New Product</span>
                </NuxtLink>
            </div>
        </header>
        <p v-if="pending" class="box info p-4" role="status">Loading products...</p>
        <section v-else-if="error" class="box empty-state" role="alert">
            <p>Unable to load products.</p>
        </section>
        <ul v-else-if="products?.length" class="box column g-2 p-3" aria-label="Products">
            <li v-for="product in products" :key="product.id">
                <NuxtLink class="secondary row wrap inline between g-2 p-3 br-small" :to="{ path: '/admin/products/editor', query: { id: product.id } }">
                    <strong class="text.break">{{ product.name }}</strong>
                    <span class="text.break">{{ product.key }} v{{ product.version }} · {{ product.type }} · {{ product.status }}</span>
                </NuxtLink>
            </li>
        </ul>
        <section v-else class="box empty-state" aria-live="polite">
            <p>No products have been created.</p>
        </section>
        <p class="box info p-4">
            New products are drafts. Only active token packages and membership offers are currently purchasable; other product types remain catalog-only until their fulfillment workflows are implemented. Membership checkout is test-mode-only and does not grant benefits.
        </p>
    </article>
</template>
