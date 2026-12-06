import { describe, expect, it, vi } from "vitest"
import { createError } from "h3"
import { getHttpErrorHint, readHttpError } from "../../app/utils/errors"
import { parseRecordId } from "../../shared/utils/records"

describe("http error handling", () => {
    it("preserves native error messages when binding invalid record IDs", async () => {
        vi.stubGlobal("createError", createError)
        vi.stubGlobal("parseRecordId", parseRecordId)
        vi.stubGlobal("useRuntimeConfig", () => ({}))
        try {
            const { DatabaseQuery } = await import("../../server/utils/DatabaseQuery")
            expect(() => new DatabaseQuery().addRecord("target", "invalid")).toThrow(expect.objectContaining({
                statusCode: 400,
                statusMessage: "Invalid record ID.",
                message: "Invalid record ID.",
            }))
        }
        finally {
            vi.unstubAllGlobals()
        }
    })

    it("reads status, message, and request ID from client and server error shapes", () => {
        const headers = new Headers({ "x-request-id": "normalized-error-request" })

        expect(readHttpError({
            statusCode: 409,
            statusMessage: "Please wait before changing your username again.",
            response: { status: 429, headers },
        })).toEqual({
            status: 409,
            message: "Please wait before changing your username again.",
            requestId: "normalized-error-request",
        })

        expect(readHttpError({
            data: { message: "Too many replies." },
            response: { status: 429, statusText: "Too Many Requests" },
        })).toEqual({
            status: 429,
            message: "Too many replies.",
        })
    })

    it("handles unknown and malformed errors without throwing", () => {
        expect(readHttpError(new Error("Unexpected failure"))).toEqual({ message: "Unexpected failure" })
        expect(readHttpError("Unexpected failure")).toEqual({ message: "Unexpected failure" })
        expect(readHttpError({ statusCode: "429", message: { text: "invalid" } })).toEqual({})
        expect(readHttpError(null)).toEqual({})
    })

    it("turns authentication failures into a sign-in warning", () => {
        expect(getHttpErrorHint({
            statusCode: 401,
            statusMessage: "Failed to authenticate request.",
            response: { headers: new Headers({ "x-request-id": "expired-session" }) },
        }, "Failed to load data.")).toEqual({
            message: "Your session is no longer valid. Please sign in again.",
            type: "warning",
            requestId: "expired-session",
        })
    })
})
