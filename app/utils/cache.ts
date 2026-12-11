import type { Ref } from "vue"
import { skipHydrate } from "pinia"

type CachePersistence = "session" | "local"

export const useCache = defineStore("cache", () => {
    const events = useEvents()
    const session = getSession()

    function refresh(persistence: CachePersistence) {
        const key = `${persistence === "local" ? "storage" : "cache"}:${session.user.id}`
        if (persistence === "local") {
            return useLocalStorage<Record<string, any>>(key, {})
        }
        return useSessionStorage<Record<string, any>>(key, {})
    }

    let cache = refresh("session")
    let localCache = refresh("local")

    function refreshCaches() {
        cache = refresh("session")
        localCache = refresh("local")
    }

    events.subscribe(Trigger.authenticatedUser, refreshCaches)
    events.subscribe(Trigger.userLoggedOut, refreshCaches)

    function get<T>(key: string, fallback: T, persistence: CachePersistence = "session"): Ref<T> {
        const target = persistence === "local" ? localCache : cache
        if (key in target.value == false) {
            target.value[key] = fallback
        }
        
        const cachedRef = ref<T>(target.value[key]) as Ref<T>
        watch (cachedRef, () => target.value[key] = cachedRef.value)
        return cachedRef
    }

    function set(key: string, value: any, persistence: CachePersistence = "session") {
        const target = persistence === "local" ? localCache : cache
        target.value[key] = value
    }

    return { cache: skipHydrate(cache), get, set }
})