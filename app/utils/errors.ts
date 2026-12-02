export interface HttpErrorDetails {
    status?: number
    message?: string
    requestId?: string
}

export interface HttpErrorHint {
    message: string
    type: "warning" | "error"
    requestId?: string
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
    return typeof value === "object" && value !== null
        ? value as Record<string, unknown>
        : undefined
}

function firstString(...values: unknown[]): string | undefined {
    for (const value of values) {
        if (typeof value === "string" && value.trim().length > 0) return value
    }

    return undefined
}

function firstStatus(...values: unknown[]): number | undefined {
    for (const value of values) {
        if (typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599) {
            return value
        }
    }

    return undefined
}

function isHeaderReader(value: unknown): value is { get(name: string): unknown } {
    return typeof asRecord(value)?.get === "function"
}

export function readHttpError(error: unknown): HttpErrorDetails {
    if (typeof error === "string") {
        return error.trim() ? { message: error } : {}
    }

    const details = asRecord(error)
    if (!details) return {}

    const response = asRecord(details.response) ?? details
    const payload = asRecord(details.data) ?? asRecord(response._data)
    const status = firstStatus(details.statusCode, details.status, payload?.statusCode, response.status)
    const message = firstString(
        payload?.statusMessage,
        payload?.message,
        details.statusMessage,
        details.message,
        details.statusText,
        response.statusText,
    )
    const headers = response.headers
    const requestId = isHeaderReader(headers) ? firstString(headers.get("x-request-id")) : undefined

    return {
        ...(status === undefined ? {} : { status }),
        ...(message === undefined ? {} : { message }),
        ...(requestId === undefined ? {} : { requestId }),
    }
}

export function getHttpErrorHint(error: unknown, fallbackMessage: string, warningStatuses: readonly number[] = []): HttpErrorHint {
    const details = readHttpError(error)
    const requiresAuthentication = details.status === 401

    return {
        message: requiresAuthentication ? "Your session is no longer valid. Please sign in again." : details.message ?? fallbackMessage,
        type: requiresAuthentication || (details.status !== undefined && warningStatuses.includes(details.status))
            ? "warning"
            : "error",
        ...(details.requestId === undefined ? {} : { requestId: details.requestId }),
    }
}
