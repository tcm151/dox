import { expect } from "vitest"
import type { AppSettings } from "../../shared/types"
import { expectStatus, fetch } from "../utils/test-server"
import { test as it } from "../utils/vitest-fixtures"

const password = "Private-access-test-password"

it("uses the SSR cookie for private pages and media, but not browser API authentication", async ({ appSettings, temporaryAccounts }) => {
    const active = await temporaryAccounts.create("PrivAccess", password)
    const other = await temporaryAccounts.create("PrivOther", password)
    const privateSettings: AppSettings = {
        ...appSettings.original,
        admin: {
            ...appSettings.original.admin,
            access: { private: true },
        },
    }

    await expectStatus(await appSettings.update(privateSettings), 200, "enable private site access")

    const profileResponse = await fetch("/api/profile/authenticate", {
        headers: { Authorization: active.accessToken },
    })
    expectStatus(profileResponse, 200, "resolve active profile and issue its cookie")
    const issuedCookie = profileResponse.headers.get("set-cookie")
    expect(issuedCookie).toMatch(/cf_session=.*;\s*HttpOnly/i)
    const activeCookie = issuedCookie?.split(";")[0]
    expect(activeCookie).toBeDefined()

    const anonymousPage = await fetch("/feed/home", { redirect: "manual" })
    expectStatus(anonymousPage, 302, "redirect protected page to access landing")
    expect(anonymousPage.headers.get("location")).toBe("/access?returnTo=%2Ffeed%2Fhome")

    const cookiePage = await fetch("/feed/home", {
        headers: { Cookie: activeCookie! },
        redirect: "manual",
    })
    expectStatus(cookiePage, 200, "render protected page using the SSR cookie")
    expect(cookiePage.headers.get("cache-control")).toContain("private")
    const html = await cookiePage.text()
    expect(html).toContain(active.user.id)
    expect(html).toContain(active.user.name)
    expect(html).not.toContain(active.accessToken)

    expectStatus(await fetch("/about"), 200, "keep public information available")
    expectStatus(await fetch("/api/settings/default"), 200, "keep public settings available")

    const anonymousApi = await fetch("/api/feed/popular?sortBy=hot")
    expectStatus(anonymousApi, 401, "deny protected API without bearer token")
    const cookieOnlyApi = await fetch("/api/feed/popular?sortBy=hot", {
        headers: { Cookie: activeCookie! },
    })
    expectStatus(cookieOnlyApi, 401, "do not use the SSR cookie as a browser API credential")
    expectStatus(await fetch("/api/feed/popular?sortBy=hot", {
        headers: { Authorization: active.accessToken },
    }), 200, "allow protected API with bearer token")

    expectStatus(await fetch("/cdn/image/private-access-missing"), 401, "protect media without a session")
    expectStatus(await fetch("/cdn/image/private-access-missing", {
        headers: { Cookie: activeCookie! },
    }), 404, "allow media access with a valid SSR cookie")

    const switchResponse = await fetch("/api/profile/authenticate", {
        headers: {
            Authorization: other.accessToken,
            Cookie: activeCookie!,
        },
    })
    expectStatus(switchResponse, 200, "select another profile")
    const otherCookie = switchResponse.headers.get("set-cookie")?.split(";")[0]
    expect(otherCookie).toBeDefined()
    expect(otherCookie).not.toBe(activeCookie)

    const mismatchedLogout = await fetch("/api/profile/logout", {
        method: "POST",
        headers: {
            Authorization: active.accessToken,
            Cookie: otherCookie!,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ clear: true }),
    })
    expectStatus(mismatchedLogout, 204, "logout a different saved profile")
    expect(mismatchedLogout.headers.get("set-cookie")).toBeNull()

    const activeLogout = await fetch("/api/profile/logout", {
        method: "POST",
        headers: {
            Authorization: other.accessToken,
            Cookie: otherCookie!,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ clear: false }),
    })
    expectStatus(activeLogout, 204, "clear the matching active cookie on logout")
    expect(activeLogout.headers.get("set-cookie")).toMatch(/cf_session=.*(?:Max-Age=0|1970)/i)

    const invalidatingLogout = await fetch("/api/profile/logout", {
        method: "POST",
        headers: {
            Authorization: other.accessToken,
            Cookie: otherCookie!,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ clear: true }),
    })
    expectStatus(invalidatingLogout, 204, "invalidate the active session")

    const invalidatedCookiePage = await fetch("/feed/home", {
        headers: { Cookie: otherCookie! },
        redirect: "manual",
    })
    expectStatus(invalidatedCookiePage, 302, "do not restore an invalidated session from its cookie")
    expect(invalidatedCookiePage.headers.get("location")).toBe("/access?returnTo=%2Ffeed%2Fhome")
})
