import { createError, getRouterParam } from "h3"
import type { H3Event } from "h3"

export function httpError(statusCode: number, message: string) {
    return createError({ statusCode, statusMessage: message })
}

export function requireParameter(event: H3Event, name: string): string {
    const value = getRouterParam(event, name)
    if (!value?.trim()) {
        throw httpError(400, `Route parameter "${name}" is required.`)
    }
    return value
}