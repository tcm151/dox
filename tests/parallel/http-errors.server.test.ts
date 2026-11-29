import { expect, it } from "vitest"
import { readHttpError } from "../../app/utils/httpError"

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
