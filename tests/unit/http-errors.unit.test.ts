import { describe, expect, it, vi } from "vitest"
import { createError, createEvent } from "h3"
import { IncomingMessage, ServerResponse } from "node:http"
import { Socket } from "node:net"
import { getHttpErrorHint, readHttpError } from "../../app/utils/errors"
import { httpError, requireParameter } from "../../server/utils/httpError"
import { parseRecordId } from "../../shared/utils/records"

function createRequestEvent(params: Record<string, string>) {
    const request = new IncomingMessage(new Socket())
    const event = createEvent(request, new ServerResponse(request))
    event.context.params = params
    return event
}

describe("http error handling", () => {
    it("creates H3 errors with the requested status and message", () => {
        expect(() => {
            throw httpError(409, "This action is not available.")
        }).toThrow(expect.objectContaining({
            statusCode: 409,
            statusMessage: "This action is not available.",
            message: "This action is not available.",
        }))
    })

    it("returns a present route parameter and rejects missing or blank parameters", () => {
        expect(requireParameter(createRequestEvent({ id: "task-123" }), "id")).toBe("task-123")

        const missingParams: Record<string, string>[] = [{}, { id: "" }, { id: "   " }]
        for (const params of missingParams) {
            expect(() => requireParameter(createRequestEvent(params), "id")).toThrow(expect.objectContaining({
                statusCode: 400,
                statusMessage: 'Route parameter "id" is required.',
            }))
        }

        expect(() => requireParameter(createRequestEvent({}), "topic")).toThrow(expect.objectContaining({
            statusCode: 400,
            statusMessage: 'Route parameter "topic" is required.',
        }))
    })

    it("preserves native error messages when binding invalid record IDs", async () => {
        vi.stubGlobal("createError", createError)
        vi.stubGlobal("parseRecordId", parseRecordId)
        vi.stubGlobal("useRuntimeConfig", () => ({}))
        try {
            const { DatabaseQuery } = await import("../../server/utils/repos/DatabaseQuery")
            expect(() => new DatabaseQuery().addRecord("target", "invalid")).toThrow(expect.objectContaining({
                statusCode: 400,
                statusMessage: "Invalid ID.",
                message: "Invalid ID: invalid.",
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
