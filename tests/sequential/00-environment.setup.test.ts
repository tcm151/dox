import { describe, expect, it } from "vitest"
import { expectStatus, fetch, stashUser, testAdminCredentials } from "../utils/test-server"
import { formatFailureReason } from "../../server/utils/health"
import type { Profile } from "../../shared/types"

type HealthReport = {
    app: string
    database: string
    failureReason: string | null
}

describe("health checks", () => {
    it("reports a ready app and database", async () => {
        const response = await fetch("/api/health")
        expect(response.ok).toBe(true)

        const health = await response.json() as HealthReport
        expect(health.app).toBe("ready")
        expect(health.database).toBe("ready")
        expect(health.failureReason).toBeNull()
    })

    it("redacts authorization credentials from health failure details", () => {
        const failure = new Error("Database request failed", {
            cause: new Error("Authorization: Bearer access-secret, retrying query"),
        })

        const reason = formatFailureReason(failure)
        expect(reason).toContain("authorization=[redacted]")
        expect(reason).not.toContain("access-secret")
    })
})

describe("default account", () => {
    it("logs in with the configured default account", async () => {
        const response = await fetch("/api/profile/login", {
            headers: {
                Authorization: btoa(`${testAdminCredentials.name}:${testAdminCredentials.password}`),
            },
        })
        if (!response.ok) {
            throw new Error(`Login failed with status ${response.status}: ${await response.text()}`)
        }

        const result = await response.json() as { tokens: { access: string }, user: Profile }
        expect(result.tokens.access).toBeTruthy()
        expect(result.user.name).toBe(testAdminCredentials.name)

        const profileResponse = await fetch("/api/profile/authenticate", {
            headers: { Authorization: result.tokens.access },
        })
        expectStatus(profileResponse, 200)

        const profile = await profileResponse.json() as Profile
        expect(profile.id).toBe(result.user.id)
        expect(profile.topics).toEqual(result.user.topics)
        expect(profile.topics).toMatchObject({ following: expect.any(Array), moderates: expect.any(Array) })
        expect(profile.votes.awards).toEqual([])
        expect(profile.votes.saves).toEqual([])

        await stashUser("admin", {
            user: result.user,
            accessToken: result.tokens.access,
        })
    })
})
