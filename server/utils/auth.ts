import { isError, type H3Event } from "h3"
import type { Profile, User } from '@@/shared/types'
import { cookie } from "@@/server/utils/cookie"
import { SessionManager, type AuthenticatedSession } from "@@/server/utils/repos/SessionManager"
import { UserManager } from "@@/server/utils/repos/UserManager"

interface RequestAuthenticationOptions {
    allowCookie?: boolean
}

export const authenticateLogin = async (event: H3Event) => {
    try {
        const header = atob(getHeader(event, 'Authorization') ?? "")
        const [username, password] = header.split(":", 2)
        const session = await SessionManager.authenticateLogin(username!, password!)
        cookie.setCookie(event, session)
        event.context.auth = { source: "bearer", session }
        return {
            tokens: { access: session.id },
            user: await UserManager.getProfile(session.account.user),
        }
    }
    catch (error) {
        if (isError(error) && error.statusCode >= 500) {
            throw error
        }
        throw createError({
            status: 401,
            statusText: "Failed to authenticate login.",
        })
    }
}

// TODO(0188) add confirmation-required mode for authenticated writes with email delivery required.
export const authenticateRequest = async (event: H3Event, options: RequestAuthenticationOptions = {}): Promise<User> => {
    const requestAuth = event.context.auth
    if (requestAuth?.source === "bearer") return requestAuth.session.account.user

    if (options.allowCookie) {
        const session = requestAuth?.session ?? await cookie.authenticateCookie(event)
        if (session) return session.account.user
    }

    try {
        const token = getHeader(event, 'Authorization') ?? ""
        const session = await SessionManager.authenticateToken(token)
        event.context.auth = { source: "bearer", session }
        return session.account.user
    }
    catch (error) {
        if (isError(error) && error.statusCode >= 500) {
            throw error
        }
        throw createError({
            status: 401,
            statusText: "Failed to authenticate request.",
        })
    }
}

export const authenticateOptionalRequest = async (event: H3Event, options: RequestAuthenticationOptions = {}): Promise<User | undefined> => {
    const token = getHeader(event, "Authorization")
    if (!token && !options.allowCookie) return undefined
    try {
        return await authenticateRequest(event, options)
    }
    catch (error) {
        if (isError(error) && error.statusCode === 401) return undefined
        throw error
    }
}

export function getBearerSession(event: H3Event): AuthenticatedSession {
    const requestAuth = event.context.auth
    if (requestAuth?.source === "bearer") return requestAuth.session
    throw createError({
        status: 401,
        statusText: "Failed to authenticate request.",
    })
}

export const authenticateProfile = async (event: H3Event, syncCookie = false): Promise<Profile> => {
    try {
        const user = await authenticateRequest(event)
        if (syncCookie) cookie.setCookie(event, getBearerSession(event))
        return await UserManager.getProfile(user)
    }
    catch (error) {
        if (isError(error) && error.statusCode >= 500) {
            throw error
        }
        throw createError({
            status: 401,
            statusText: "This session is expired.",
        })
    }
}

export const invalidateSession = async (event: H3Event, clear: boolean) => {
    try {
        const token = getHeader(event, 'Authorization') ?? ""
        if (clear) {
            await SessionManager.invalidateToken(token)
        }
        cookie.clear(event, token)
    }
    catch (error) {
        if (isError(error) && error.statusCode >= 500) {
            throw error
        }
        throw createError({
            status: 403,
            statusText: "You aren't allowed invalidate this session.",
        })
    }
}