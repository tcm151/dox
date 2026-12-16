<template>
    <footer class="content-width row inline between px-4 my-5">
        <div class="links column g-1">
            <NuxtLink to="/about">About</NuxtLink>
            <NuxtLink to="/contact">Contact</NuxtLink>
        </div>
        <img class="icon" src="/images/surrealdb-icon.png">
    </footer>
</template>

<style scoped lang="scss">
footer.row {
    order: 9999;

    .links {
        font-weight: var(--fw-bold);

        a:hover {
            color: var(--link);
        }
    }

    .icon {
        flex: 0 1;
        height: 2rem;
        object-fit: contain;
        filter: grayscale(100%);
    }
}
</style>
