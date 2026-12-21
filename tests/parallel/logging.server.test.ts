import { randomUUID } from "node:crypto"
import { describe, expect, it } from "vitest"
import { expectStatus, fetch, grabExampleServer, grabUser } from "../utils/test-server"
import { redactLogData, redactLogText } from "../../server/utils/logRedaction"
import { uniqueTestId } from "../utils/test-data"

const admin = await grabUser("admin")
const exampleServer = await grabExampleServer("default")
const member = exampleServer.users.sampleUser03

type LoggedError = {
    id: string
    status: number
    request: {
        id?: string
        path?: string
        durationMs?: number
        headers: Record<string, unknown>
    }
    data: Record<string, unknown>
}

describe("error logging and redaction", () => {
    it("validates regular API input and exposes database errors to developers", async () => {
        const requestIds: string[] = []

        try {
            const profileResponse = await member.fetchRaw("/api/profile/update", {
                method: "POST",
                body: { name: "x" },
            })
            expectStatus(profileResponse, 400)
            const profileError = profileResponse._data as Record<string, unknown>
            expect(profileError.statusMessage).toBe("Validation failed for: ProfileUpdate")
            expect(profileError.message).toBe("name: Invalid user.name")
            expect(JSON.stringify(profileError)).not.toContain("Assertion failed")
            const profileRequestId = profileResponse.headers.get("x-request-id")
            if (profileRequestId) requestIds.push(profileRequestId)

            const developerResponse = await admin.fetchRaw("/api/developer/database/query", {
                method: "POST",
                body: { query: "SELECT * FROM" },
            })
            expectStatus(developerResponse, 500)
            const developerError = developerResponse._data as Record<string, unknown>
            expect(developerError.statusMessage).not.toBe("Failed to execute query.")
            expect(developerError.message).not.toBe("Failed to execute query.")
            expect(typeof developerError.statusMessage).toBe("string")
            const developerRequestId = developerResponse.headers.get("x-request-id")
            if (developerRequestId) requestIds.push(developerRequestId)
        }
        finally {
            for (const requestId of requestIds) {
                await admin.query(`DELETE error WHERE request.id = "${requestId}";`)
            }
        }
    })

    it("correlates an error response without persisting request secrets", async () => {
        const secret = `request-log-${uniqueTestId()}`
        let requestId: string | null = null

        try {
            const response = await fetch(`/api/not-found?token=${encodeURIComponent(secret)}`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${secret}`,
                    Cookie: `session=${secret}`,
                    "Content-Type": "application/json",
                    "X-Request-ID": "caller-controlled",
                    Referer: `https://example.invalid/path?token=${encodeURIComponent(secret)}`,
                    "User-Agent": `client Bearer ${secret} /?refresh_token=${secret}`,
                },
                body: JSON.stringify({ password: secret }),
            })
            expectStatus(response, 400)

            requestId = response.headers.get("x-request-id")
            expect(await response.json()).toMatchObject({
                statusCode: 400,
                statusMessage: "There is nothing here.",
                message: "",
            })
            expect(requestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
            expect(requestId).not.toBe("caller-controlled")

            const errors = await admin.fetch<LoggedError[]>("/api/developer/error?limit=250&codes=400&start=&end=")
            const loggedError = errors.find(error => error.request.id === requestId)

            expect(loggedError).toBeDefined()
            expect(loggedError!.request.path).toBe("/api/not-found")
            expect(loggedError!.request.durationMs).toEqual(expect.any(Number))
            expect(loggedError!.request.headers.authorization).toBeUndefined()
            expect(loggedError!.request.headers.cookie).toBeUndefined()
            expect(JSON.stringify(loggedError)).not.toContain(secret)

            const exactErrors = await admin.fetch<LoggedError[]>(`/api/developer/error?requestId=${encodeURIComponent(requestId)}&limit=1&codes=500&start=2099-01-01&end=2099-01-02`)
            expect(exactErrors).toHaveLength(1)
            expect(exactErrors[0].request.id).toBe(requestId)
        }
        finally {
            if (requestId) {
                await admin.query(`DELETE error WHERE request.id = "${requestId}";`)
            }
        }
    })

    it("ignores page-not-found errors while keeping API 404 diagnostics", async () => {
        const pagePath = `/scraper-probe-${randomUUID()}`
        const pageResponse = await fetch(pagePath)
        expectStatus(pageResponse, 404)

        const pageErrors = await admin.query<Array<{ id: string }[]>>(
            `SELECT id FROM error WHERE request.path = "${pagePath}"`,
        )
        expect(pageErrors[0]).toHaveLength(0)

        let requestId: string | null = null
        try {
            const apiPath = `/api/topic/not-found-${randomUUID()}/profile`
            const apiResponse = await admin.fetchRaw(apiPath, {
                headers: { Accept: "text/html" },
            })
            expectStatus(apiResponse, 404)
            requestId = apiResponse.headers.get("x-request-id")
            expect(apiResponse.headers.get("content-type")).toContain("application/json")
            expect(apiResponse._data).toMatchObject({
                error: true,
                statusCode: 404,
                statusMessage: expect.any(String),
                message: expect.any(String),
            })
            expect(requestId).toBeTruthy()

            const apiErrors = await admin.fetch<LoggedError[]>(
                `/api/developer/error?requestId=${encodeURIComponent(requestId!)}&limit=1&codes=500&start=2099-01-01&end=2099-01-02`,
            )
            expect(apiErrors).toHaveLength(1)
            expect(apiErrors[0].status).toBe(404)
            expect(apiErrors[0].request.path).toBe(apiPath)
        }
        finally {
            if (requestId) {
                await admin.query(`DELETE error WHERE request.id = "${requestId}";`)
            }
        }
    })

    it("redacts sensitive error-data fields while retaining safe diagnostics", () => {
        expect(redactLogData({
            retryAfter: 30,
            password: "test-password",
            nested: { apiToken: "test-token", status: "rejected" },
        })).toEqual({
            retryAfter: 30,
            password: "[REDACTED]",
            nested: { apiToken: "[REDACTED]", status: "rejected" },
        })

        expect(redactLogData("Bearer hidden-value")).toEqual({ value: "Bearer [REDACTED]" })
        expect(redactLogData(["safe", { token: "hidden-value" }])).toEqual({
            value: ["safe", { token: "[REDACTED]" }],
        })
    })

    it("redacts credentials and sensitive query parameters in log text", () => {
        expect(redactLogText("Bearer bearer-value Basic Zm9vOmJhcg== /?refresh_token=secret-value&safe=ok"))
            .toBe("Bearer [REDACTED] Basic [REDACTED] /?refresh_token=[REDACTED]&safe=ok")
    })
})
