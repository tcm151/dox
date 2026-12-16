import type { RouterMethod } from "h3"
import type { $Fetch as OfetchFetch, FetchOptions, FetchRequest } from "ofetch"
import type { AsyncDataRequestStatus, UseFetchOptions } from "#app"
import type { Feed, Page, FeedType, SortType, Sortable } from "@@/shared/types"
import type { ComputedRef, Ref } from "vue"
import { computed, onScopeDispose, ref, shallowRef, toValue, watch } from "vue"

export type FreshDataKind = "feed" | "inbox"

type ApiFetchOptions = Omit<FetchOptions<"json">, "method"> & {
    method?: RouterMethod | Uppercase<RouterMethod>
}

interface FreshDatasource {
    kind: FreshDataKind
    canRefresh?: () => boolean
    userId: () => string
    routePath: () => string
    url: () => string
    status: Ref<AsyncDataRequestStatus>
    refresh: () => Promise<void>
}

interface TrackedFreshDatasource extends FreshDatasource {
    refreshAfterCurrent: boolean
}

const staleAfterMs = 60_000
const datasources = new Set<TrackedFreshDatasource>()
const successfulLoads = new Map<string, number>()
const lastAttempts = new Map<string, number>()
const invalidations = new Map<string, number>()
const activeRefreshes = new Map<string, Promise<void>>()

function datasourceKey(source: FreshDatasource) {
    return `${source.userId()}:${source.kind}:${source.routePath()}:${source.url()}`
}

function invalidationKey(kind: FreshDataKind, userId: string) {
    return `${userId}:${kind}`
}

function isStale(source: FreshDatasource) {
    const key = datasourceKey(source)
    const loadedAt = successfulLoads.get(key) ?? 0
    const invalidatedAt = invalidations.get(invalidationKey(source.kind, source.userId())) ?? 0

    return !loadedAt || Date.now() - loadedAt > staleAfterMs || invalidatedAt > loadedAt
}

function refreshAfterCurrent(source: TrackedFreshDatasource) {
    const key = datasourceKey(source)
    if (!source.refreshAfterCurrent || source.status.value === "pending" || activeRefreshes.has(key)) return

    source.refreshAfterCurrent = false
    void refreshDatasource(source)
}

function refreshDatasource(source: TrackedFreshDatasource): Promise<void> {
    if (source.canRefresh && !source.canRefresh()) return Promise.resolve()

    const key = datasourceKey(source)
    const activeRefresh = activeRefreshes.get(key)
    if (activeRefresh) return activeRefresh

    const request = Promise.resolve().then(() => source.refresh()).then(() => {
        if (source.status.value === "success") {
            successfulLoads.set(key, Date.now())
        }
    })
    activeRefreshes.set(key, request)

    const finish = () => {
        if (activeRefreshes.get(key) === request) activeRefreshes.delete(key)
        refreshAfterCurrent(source)
    }
    void request.then(finish, finish)

    return request
}

export function getFreshDataKind(url: string): FreshDataKind | undefined {
    const path = new URL(url, "http://localhost").pathname
    if (path === "/api/profile/notifications") return "inbox"
    if (
        path === "/api/feed"
        || /^\/api\/feed\/[^/]+(?:\/items)?$/.test(path)
        || /^\/api\/(?:post|thread|link|gallery|audio|recording)$/.test(path)
        || /^\/api\/user\/[^/]+\/feed$/.test(path)
        || /^\/api\/topic\/[^/]+\/(?:feed|pins)$/.test(path)
    ) {
        return "feed"
    }
}

export function getFreshMutationKind(url: string, method = "POST"): FreshDataKind | undefined {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(method.toUpperCase())) return

    const path = new URL(url, "http://localhost").pathname
    if (
        path === "/api/profile/notifications/dismiss"
        || /^\/api\/profile\/notifications\/[^/]+\/dismiss$/.test(path)
    ) {
        return "inbox"
    }

    if ([
        /^\/api\/(?:post|thread|link)\/(?:add)$/,
        /^\/api\/recording\/publish$/,
        /^\/api\/gallery\/publish$/,
        /^\/api\/(?:post|thread|link|gallery|recording)\/[^/]+\/(?:edit|delete|archive|pin|award|tag\/add|reply)$/,
        /^\/api\/comment\/(?:add|[^/]+\/(?:edit|delete|award))$/,
        /^\/api\/image\/[^/]+\/delete$/,
        /^\/api\/vote\/[^/]+\/(?:save|unsave)$/,
        /^\/api\/topic\/[^/]+\/(?:update|lock|unlock|follow|unfollow|pins\/add|pins\/[^/]+\/(?:update|delete))$/,
        /^\/api\/user\/[^/]+\/(?:follow|unfollow)$/,
        /^\/api\/feed\/add$/,
        /^\/api\/feed\/[^/]+\/(?:update|delete|follow|unfollow)$/,
        /^\/api\/admin\/pin\/[^/]+\/(?:update|delete)$/,
        /^\/api\/moderation\/(?:post|thread|link|gallery|recording|comment)\/[^/]+\/(?:lock|slow)\/(?:apply|clear)$/,
        /^\/api\/(?:report\/[^/]+\/(?:resolve|remove|reopen|appeal(?:\/(?:accept|reject))?)|topic\/[^/]+\/reports\/[^/]+\/(?:resolve|remove|reopen|appeal(?:\/(?:accept|reject))?|remove-topic))$/,
    ].some(pattern => pattern.test(path))) {
        return "feed"
    }
}

export function trackFreshDatasource(source: FreshDatasource) {
    const tracked: TrackedFreshDatasource = { ...source, refreshAfterCurrent: false }
    const key = datasourceKey(tracked)
    if (tracked.status.value === "pending") lastAttempts.set(key, performance.now())
    if (tracked.status.value === "success" && !successfulLoads.has(key)) {
        successfulLoads.set(key, Date.now())
    }

    datasources.add(tracked)
    const stopWatching = watch(tracked.status, (status, previous) => {
        if (status === "pending") {
            lastAttempts.set(datasourceKey(tracked), performance.now())
        }
        if (status === "success" && previous !== "success") {
            successfulLoads.set(datasourceKey(tracked), Date.now())
        }
        if (status === "success" || status === "error") refreshAfterCurrent(tracked)
    })

    onScopeDispose(() => {
        stopWatching()
        datasources.delete(tracked)
    })

    return () => refreshDatasource(tracked)
}

export function markFreshDataChanged(kind: FreshDataKind, userId: string) {
    invalidations.set(invalidationKey(kind, userId), Date.now())

    for (const source of datasources) {
        if (source.kind !== kind || source.userId() !== userId) continue

        const key = datasourceKey(source)
        if (source.status.value === "pending" || activeRefreshes.has(key)) {
            source.refreshAfterCurrent = true
        }
        else {
            void refreshDatasource(source)
        }
    }
}

export function refreshFreshDataOnNavigation(path: string, navigationStartedAt = performance.now()) {
    for (const source of datasources) {
        const key = datasourceKey(source)
        const lastAttempt = lastAttempts.get(key) ?? 0
        if (
            source.routePath() === path
            && source.status.value !== "pending"
            && lastAttempt < navigationStartedAt
            && isStale(source)
        ) {
            void refreshDatasource(source)
        }
    }
}

function getToken(headers: HeadersInit | undefined): string | undefined {
    return new Headers(headers).get("Authorization") ?? undefined
}

function sessionExpired(error: unknown): boolean {
    const { status, message } = readHttpError(error)
    return status === 401 && ["Failed to authenticate request.", "This session is expired."].includes(message ?? "")
}

function getRequestToken(isAuthenticated: boolean, accessToken: string) {
    if (import.meta.server) return useRequestEvent()?.context.auth?.session.id ?? ""
    return isAuthenticated ? accessToken : ""
}

export function useDatasource<T>(
    url: string | Ref<string> | (() => string),
    options: UseFetchOptions<T> = {},
    wrapRefresh?: (refresh: () => Promise<void>) => Promise<void>,
) {
    const hints = useHints()
    const session = getSession()

    const responseErrorHooks = options.onResponseError === undefined
        ? [] : Array.isArray(options.onResponseError) ? options.onResponseError : [options.onResponseError]
    const datasource = useFetch(url, {
        deep: true,
        headers: computed(() => ({
            Authorization: getRequestToken(session.isAuthenticated, session.tokens.access)
        })),
        ...options,
        onResponseError: [
            ({ options: requestOptions, response }) => {
                if (!ENV.isClient() || !sessionExpired(response)) return

                const accessToken = getToken(requestOptions.headers)
                if (accessToken && session.invalidateToken(accessToken)) {
                    hints.addHttpError(response, "Failed to load data.")
                }
            },
            ...responseErrorHooks,
        ],
    })

    watch(datasource.error, (error) => {
        if (error && ENV.isClient() && !sessionExpired(error)) {
            hints.addHttpError(error, "Failed to load data.")
        }
    }, { immediate: true })

    if (options.watch !== false) {
        watch(() => session.user.id, () => datasource.clear(), { flush: "sync" })
    }

    const executeRefresh = () => datasource.refresh({ dedupe: "defer" })
    const refreshDatasource = wrapRefresh ? () => wrapRefresh(executeRefresh) : executeRefresh
    const sourceUrl = () => toValue(url)
    const kind = ENV.isClient() ? getFreshDataKind(sourceUrl()) : undefined
    if (!kind) return wrapRefresh ? { ...datasource, refresh: refreshDatasource } : datasource

    const route = useRoute()
    const refresh = trackFreshDatasource({
        kind,
        canRefresh: () => kind !== "inbox" || session.isAuthenticated,
        userId: () => session.user.id,
        routePath: () => route.path,
        url: sourceUrl,
        status: datasource.status,
        refresh: refreshDatasource,
    })

    return { ...datasource, refresh }
}

export function useAuthenticatedDatasource<T>(
    url: string | Ref<string> | (() => string),
    options: Omit<UseFetchOptions<T>, "server"> = {}
) {
    return useDatasource<T>(url, {
        ...options,
        server: false,
    })
}

export function useFeedPreferences() {
    const userSettings = useUserSettings()

    const homeFeed = computed<FeedType>(() => userSettings.preferences.feed.type)
    const feedSort = computed<SortType>(() => userSettings.preferences.feed.sort)
    const commentSort = computed<SortType>(() => userSettings.preferences.comments.sort)

    return { homeFeed, feedSort, commentSort }
}

interface RememberedViewSort {
    sort: SortType
    preference: SortType
}

export function useViewSort(
    preference: ComputedRef<SortType>,
    key?: string | Ref<string> | (() => string),
) {
    const session = getSession()
    const rememberedSorts = useState<Record<string, RememberedViewSort>>("feed-view-sorts", () => ({}))
    const viewKey = key ?? ""
    const stateKey = computed(() => `${session.user.id}:${toValue(viewKey)}`)

    function remember(value: SortType) {
        if (key === undefined) return
        rememberedSorts.value[stateKey.value] = { sort: value, preference: preference.value }
    }

    function restore() {
        if (key === undefined) return preference.value

        const remembered = rememberedSorts.value[stateKey.value]
        if (remembered?.preference === preference.value) return remembered.sort

        remember(preference.value)
        return preference.value
    }

    const sort = ref(key === undefined ? preference.value : restore())
    let changed = false

    watch(preference, (value) => {
        if (!changed) {
            sort.value = value
            remember(value)
        }
    })

    function reset() {
        changed = false
        sort.value = restore()
    }

    watch(
        [() => session.user.id, () => session.isAuthenticated],
        reset,
        { flush: "sync" },
    )
    if (key !== undefined) watch(() => toValue(key), reset, { flush: "sync" })

    function setSort(value: SortType) {
        changed = true
        sort.value = value
        remember(value)
    }

    return { sort, setSort }
}

type FeedDatasourceOptions<T> = Pick<UseFetchOptions<Page<T>>, "query" | "server"> & {
    sorting?: boolean
    sortBy?: Ref<SortType>
}

type FeedPageCache = Record<string, Page<{ id: string }>>

export function useFeedDatasource<T extends { id: string }>(
    endpoint: string | Ref<string> | (() => string),
    options: FeedDatasourceOptions<T> = {},
) {
    const session = getSession()
    const preferences = useFeedPreferences()

    const { data: cachedPages } = useNuxtData<FeedPageCache>("feed:datasource-pages")
    if (import.meta.client && !cachedPages.value) cachedPages.value = {}

    const { query: queryOptions, sorting = false, sortBy: sortOverride, server } = options
    const requestUrl = () => toValue(endpoint)
    const viewSort = useViewSort(preferences.feedSort, sortOverride ? undefined : requestUrl)
    const sortBy = sortOverride ?? viewSort.sort

    const query = computed(() => {
        const queryOptionsValue = toValue(queryOptions)
        return {
            pageSize: 20,
            offset: 0,
            ...(queryOptionsValue ?? {}),
            sortBy: sorting ? sortBy.value : queryOptionsValue?.sortBy,
        }
    })

    const initialViewerId = session.user.id
    const pageKey = computed(() => `feed:${JSON.stringify([requestUrl(), query.value, initialViewerId])}`)
    const cacheKey = computed(() => `feed:${JSON.stringify([requestUrl(), query.value, session.user.id])}`)
    const retainedPage = shallowRef<Page<T>>()
    const page = useDatasource<Page<T>>(endpoint, {
        key: pageKey,
        query,
        server,
        getCachedData: (_key, nuxtApp, { cause }) => {
            if (cause !== "initial") return
            const cachedPage = import.meta.client ? cachedPages.value?.[cacheKey.value] : undefined
            if (cachedPage) return cachedPage as Page<T>
            if (nuxtApp.isHydrating) return nuxtApp.payload.data[_key] as Page<T> | undefined
            return nuxtApp.static.data[_key] as Page<T> | undefined
        },
    }, async (refresh): Promise<void> => {
        retainedPage.value = page.data.value ?? retainedPage.value
        await refresh()
        if (page.status.value === "success") retainedPage.value = undefined
    })

    const hints = useHints()

    const loading = ref(false)
    const displayedPage = computed(() => page.data.value ?? retainedPage.value)
    const data = computed(() => displayedPage.value?.items)
    const more = computed(() => displayedPage.value?.more ?? false)

    function cachePage(key: string, value: Page<T>) {
        if (!import.meta.client) return
        cachedPages.value = { ...cachedPages.value, [key]: value }
    }

    watch([page.data, page.status, cacheKey], ([value, status, key]) => {
        if (status === "success" && value) cachePage(key, value)
    }, { immediate: true })

    watch([requestUrl, query, () => session.user.id], () => { retainedPage.value = undefined }, { flush: "sync" })

    const pagination = new AbortController()
    onScopeDispose(() => pagination.abort())

    const route = useRoute()
    let routeChanged = false
    watch(() => route.fullPath, () => { routeChanged = true }, { flush: "sync" })
    onScopeDispose(() => {
        if (routeChanged || !import.meta.client || !cachedPages.value) return
        const nextCache = { ...cachedPages.value }
        delete nextCache[cacheKey.value]
        cachedPages.value = nextCache
    })

    async function loadMore() {
        const currentPage = displayedPage.value
        if (!currentPage?.more || loading.value || page.status.value === "pending") return

        const requestQuery = query.value
        loading.value = true
        try {
            const nextPage = await ($fetch as OfetchFetch)<Page<T>>(requestUrl(), {
                signal: pagination.signal,
                headers: { Authorization: session.isAuthenticated ? session.tokens.access : "" },
                query: {
                    ...requestQuery,
                    pageSize: currentPage.pageSize,
                    offset: currentPage.offset + currentPage.pageSize,
                },
            })

            if (
                pagination.signal.aborted
                || requestQuery !== query.value
                || currentPage !== displayedPage.value
            ) return

            const seenIds = new Set(currentPage.items.map(item => item.id))
            const items = [...currentPage.items]
            for (const item of nextPage.items) {
                if (seenIds.has(item.id)) continue
                seenIds.add(item.id)
                items.push(item)
            }

            const updatedPage = { ...nextPage, items }
            page.data.value = updatedPage
            cachePage(cacheKey.value, updatedPage)
            retainedPage.value = undefined
        }
        catch (error) {
            if (pagination.signal.aborted) return
            hints.addError(
                error instanceof Error ? error.message : "Unable to load more feed items.",
                error,
            )
        }
        finally {
            loading.value = false
        }
    }

    function setSort(type: SortType) {
        if (sortBy.value === type) return
        if (sortOverride) {
            sortOverride.value = type
            void page.refresh()
        }
        else viewSort.setSort(type)
    }

    return {
        data,
        status: page.status,
        pending: page.pending,
        refresh: page.refresh,
        loading,
        more,
        loadMore,
        sortBy,
        sorting,
        setSort,
    }
}

export function useSavedFeedDatasource(feedId: ComputedRef<string>) {
    const definition = useDatasource<Feed>(() => `/api/feed/${feedId.value}`, { server: false })
    const sortBy = ref<SortType>("hot")

    const items = useFeedDatasource<Sortable>(() => `/api/feed/${feedId.value}/items`, {
        sorting: true,
        sortBy: sortBy,
        server: false,
    })

    watch(definition.data, (value) => {
        if (value) sortBy.value = value.sort
    }, { immediate: true })

    return {
        definition,
        ...items,
    }
}

export type FeedDatasource<T extends { id: string }> = ReturnType<typeof useFeedDatasource<T>>

export async function useApi<T>(
    url: FetchRequest,
    options: ApiFetchOptions = {}
) {
    const session = getSession()
    const accessToken = session.isAuthenticated ? session.tokens.access : ""
    const requestHeaders = options.headers ?? { Authorization: accessToken }
    const requestToken = getToken(requestHeaders) === accessToken ? accessToken : ""
    const response = await ($fetch as OfetchFetch)<T>(url, {
        method: "POST",
        headers: {
            Authorization: accessToken
        },
        ...options
    })
    .catch((error: unknown) => {
        if (ENV.isClient() && requestToken && sessionExpired(error)) {
            session.invalidateToken(requestToken)
        }
        throw error
    })

    const kind = typeof url === "string" ? getFreshMutationKind(url, options.method) : undefined
    if (kind) markFreshDataChanged(kind, session.user.id)

    return response
}