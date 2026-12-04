import { isError, type H3Event } from "h3"
import type { Profile, User } from '@@/shared/types'
import { SessionManager } from "@@/server/utils/repos/SessionManager"
import { UserManager } from "@@/server/utils/repos/UserManager"

export const authenticateLogin = async (event: H3Event) => {
    try {
        const header = atob(getHeader(event, 'Authorization') ?? "")
        const [username, password] = header.split(":", 2)
        const session = await SessionManager.authenticateLogin(username!, password!)
        event.context.account = session.account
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
export const authenticateRequest = async (event: H3Event): Promise<User> => {
    try {
        const token = getHeader(event, 'Authorization') ?? ""
        let session = await SessionManager.authenticateToken(token)
        event.context.account = session.account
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

export const authenticateOptionalRequest = async (event: H3Event): Promise<User | undefined> => {
    const token = getHeader(event, "Authorization")
    if (!token) return undefined
    try {
        return await authenticateRequest(event)
    }
    catch (error) {
        if (isError(error) && error.statusCode === 401) return undefined
        throw error
    }
}

export const authenticateProfile = async (event: H3Event): Promise<Profile> => {
    try {
        const user = await authenticateRequest(event)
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