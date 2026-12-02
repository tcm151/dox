import type { NitroFetchRequest, NitroFetchOptions } from "nitropack/types"
import type { UseFetchOptions } from "#app"
import { getFreshDataKind, getFreshMutationKind, markFreshDataChanged, trackFreshDatasource } from "./freshness"

function getAuthorizationToken(headers: HeadersInit | undefined): string | undefined {
    return new Headers(headers).get("Authorization") ?? undefined
}

function isSessionAuthenticationFailure(error: unknown): boolean {
    const { status, message } = readHttpError(error)
    return status === 401 && [
        "Failed to authenticate request.",
        "This session is expired.",
    ].includes(message ?? "")
}

export function useDatasource<T>(
    url: string | Ref<string> | (() => string),
    options: UseFetchOptions<T> = {},
    wrapRefresh?: (refresh: () => Promise<void>) => Promise<void>,
) {
    const session = getSession()
    const hints = useHints()
    const responseErrorHooks = options.onResponseError === undefined
        ? []
        : Array.isArray(options.onResponseError)
            ? options.onResponseError
            : [options.onResponseError]
    const datasource = useFetch(url, {
        deep: true,
        headers: computed(() => ({
            Authorization: session.isAuthenticated ? session.tokens.access : ""
        })),
        ...options,
        onResponseError: [
            ({ options: requestOptions, response }) => {
                if (!ENV.isClient() || !isSessionAuthenticationFailure(response)) return

                const accessToken = getAuthorizationToken(requestOptions.headers)
                if (accessToken && session.invalidateExpiredToken(accessToken)) {
                    hints.addHttpError(response, "Failed to load data.")
                }
            },
            ...responseErrorHooks,
        ],
    })

    watch(datasource.error, (error) => {
        if (error && ENV.isClient() && !isSessionAuthenticationFailure(error)) {
            hints.addHttpError(error, "Failed to load data.")
        }
    }, { immediate: true })

    if (options.watch !== false) {
        watch(() => session.user.id, () => datasource.clear(), { flush: "sync" })
    }

    const executeRefresh = () => datasource.refresh({ dedupe: "defer" })
    const refreshDatasource = wrapRefresh ? () => wrapRefresh(executeRefresh) : executeRefresh
    const sourceUrl = () => typeof url === "function" ? url() : unref(url)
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

export async function useApi<T>(
    url: NitroFetchRequest,
    options: NitroFetchOptions<NitroFetchRequest> = {}
) {
    const session = getSession()
    const accessToken = session.isAuthenticated ? session.tokens.access : ""
    const requestHeaders = options.headers ?? { Authorization: accessToken }
    const requestToken = getAuthorizationToken(requestHeaders) === accessToken ? accessToken : ""
    const response = await $fetch<T>(url, {
        method: "POST",
        headers: {
            Authorization: accessToken
        },
        ...options
    }).catch((error: unknown) => {
        if (ENV.isClient() && requestToken && isSessionAuthenticationFailure(error)) {
            session.invalidateExpiredToken(requestToken)
        }
        throw error
    })

    const kind = typeof url === "string" ? getFreshMutationKind(url, options.method) : undefined
    if (kind) markFreshDataChanged(kind, session.user.id)

    return response
}