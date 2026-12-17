<template>
    <footer class="content-width row inline between g-3 px-4 my-5">
        <div class="column g-2">
            <div class="links column g-1">
                <NuxtLink to="/about">About</NuxtLink>
                <NuxtLink to="/contact">Contact</NuxtLink>
            </div>
        </div>
        <span class="text small">This site is powered by <a class="text underline" href="https://github.com/tcm151/dox">ClassicForum</a>.</span>
        <img class="icon" src="/images/surrealdb-icon.png">
    </footer>
</template>

<style scoped lang="scss">
footer.row {
    order: 9999;

    .links {
        font-weight: var(--fw-bold);

        a:hover {
            color: var(--info);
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
