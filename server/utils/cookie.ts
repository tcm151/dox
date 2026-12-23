import { deleteCookie, getCookie, isError, setCookie as setResponseCookie, type H3Event } from "h3"
import { SessionManager, type AuthenticatedSession } from "@@/server/utils/repos/SessionManager"

const name = "cf_session"

async function authenticateCookie(event: H3Event) {
    const token = getCookie(event, name)
    if (!token) return undefined

    try {
        const session = await SessionManager.authenticateToken(token)
        event.context.auth = { source: "cookie", session }
        return session
    }
    catch (error) {
        if (!isError(error) || ![401, 404].includes(error.statusCode)) throw error
        deleteCookie(event, name, { path: "/" })
        return undefined
    }
}

function setCookie(event: H3Event, session: Pick<AuthenticatedSession, "id" | "expiresAt">) {
    const expires = new Date(Date.parse(session.expiresAt))
    if (!Number.isFinite(expires.getTime())) {
        throw new Error("Cannot set session cookie with an invalid expiry.")
    }

    setResponseCookie(event, name, session.id, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        expires,
        maxAge: Math.max(0, Math.floor((expires.getTime() - Date.now()) / 1000)),
    })
}

async function setToken(event: H3Event, token: string) {
    const session = await SessionManager.authenticateToken(token)
    setCookie(event, session)
}

function clear(event: H3Event, token: string) {
    if (getCookie(event, name) !== token) return
    deleteCookie(event, name, { path: "/" })
}

export const cookie = {
    authenticateCookie,
    setCookie,
    setToken,
    clear,
}
