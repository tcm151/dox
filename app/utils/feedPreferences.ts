import type { ComputedRef } from "vue"
import type { HomeFeedType, SortMode } from "@@/shared/types"
import { computed, ref, watch } from "vue"

export function useFeedPreferences() {
    const userSettings = useUserSettings()

    const homeFeed = computed<HomeFeedType>(() => userSettings.preferences.feed.type)
    const feedSort = computed<SortMode>(() => userSettings.preferences.feed.sort)
    const commentSort = computed<SortMode>(() => userSettings.preferences.comments.sort)

    return { homeFeed, feedSort, commentSort }
}

export function useViewSort(preference: ComputedRef<SortMode>) {
    const session = getSession()
    const sort = ref(preference.value)
    let changed = false

    watch(preference, (value) => {
        if (!changed) sort.value = value
    })
    watch(
        [() => session.user.id, () => session.isAuthenticated],
        () => {
            changed = false
            sort.value = preference.value
        },
        { flush: "sync" },
    )

    function setSort(value: SortMode) {
        changed = true
        sort.value = value
    }

    return { sort, setSort }
}
