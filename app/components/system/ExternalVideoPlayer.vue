<script setup lang="ts">
import type { ExternalVideoEmbed } from "@@/shared/utils/externalVideo"

const props = defineProps<{
    video: ExternalVideoEmbed
    title: string
    posterUrl?: string
}>()

const activated = ref(false)

watch(() => props.video.embedUrl, () => {
    activated.value = false
})
</script>

<template>
    <section class="external-video-player">
        <button v-if="!activated" class="player-placeholder br-medium" type="button" :aria-label="`Load ${video.provider} player`" @click.stop="activated = true">
            <img v-if="posterUrl" class="poster" :src="posterUrl" alt="" aria-hidden="true" loading="lazy" decoding="async" referrerpolicy="no-referrer">
            <span class="load-action row inline center g-2">
                <i class="fa-solid fa-play" aria-hidden="true"></i>
            </span>
        </button>
        <div v-else class="player-frame br-medium">
            <iframe
                :src="video.embedUrl"
                :title="`${title} - ${video.provider}`"
                allow="autoplay; encrypted-media; picture-in-picture"
                allowfullscreen
                referrerpolicy="strict-origin-when-cross-origin"
            ></iframe>
        </div>
        <a v-if="activated" class="fallback link mt-1" :href="video.sourceUrl" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">
            Open original {{ video.provider }} link if the player doesn't load
        </a>
    </section>
</template>

<style scoped lang="scss">
.external-video-player {
    width: 100%;
    min-width: 0;

    .player-placeholder,
    .player-frame {
        display: grid;
        width: 100%;
        aspect-ratio: 16 / 9;
        overflow: hidden;
        border-radius: inherit;
    }

    .player-placeholder {
        position: relative;
        place-items: center;
        padding: 0;
        background: var(--light-4);
    }

    .poster {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
    }

    .load-action {
        position: relative;
        i {
            font-size: 3rem;
        }
    }

    .player-frame {
        background: var(--dark-0);

        iframe {
            display: block;
            width: 100%;
            height: 100%;
            border: 0;
        }
    }

    .fallback {
        display: inline-block;
        overflow-wrap: anywhere;
    }
}
</style>
