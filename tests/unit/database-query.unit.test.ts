import { createError } from "h3"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"
import { Duration, RecordId, type Surreal } from "surrealdb"
import { parseRecordId } from "../../shared/utils/records"
import { stubDatabaseQuery } from "../utils/test-database-query"

declare const DatabaseQuery: typeof import("../../server/utils/repos/DatabaseQuery").DatabaseQuery

describe("DatabaseQuery result stub", () => {
    it.each(["queryOne", "queryOptional", "queryAll", "queryValue", "execute"] as const)(
        "records an unconfigured %s call before rejecting it",
        async (operation) => {
            const calls = stubDatabaseQuery()
            const query = new DatabaseQuery()
                .addSql("RETURN $value;")
                .addParameter("value", 42)
                .addTransaction()

            await expect(query[operation]()).rejects.toThrow(`No ${operation} handler configured`)
            expect(calls).toEqual([{ sql: "RETURN $value;", parameters: { value: 42 }, transaction: true }])
        },
    )

    it("returns configured rows, explicit empty results, and separate result sets", async () => {
        const row = { id: "post:fixture" }
        stubDatabaseQuery({
            queryOne: async () => row,
            queryOptional: () => undefined,
            queryAll: () => [row, { id: "post:another" }],
            execute: () => [[], [42]],
        })

        await expect(new DatabaseQuery().queryOne()).resolves.toEqual(row)
        await expect(new DatabaseQuery().queryOptional()).resolves.toBeUndefined()
        await expect(new DatabaseQuery().queryAll()).resolves.toEqual([row, { id: "post:another" }])
        await expect(new DatabaseQuery().execute()).resolves.toEqual([[], [42]])
    })

    it.each([
        { name: "undefined", row: undefined },
        { name: "null", row: null },
    ])("rejects a $name queryOne result with a 404", async ({ row }) => {
        stubDatabaseQuery({ queryOne: () => row })

        await expect(new DatabaseQuery().queryOne()).rejects.toMatchObject({ statusCode: 404 })
    })

    it("records parameter snapshots and restores the global stub at test end", async () => {
        const original = Object.getOwnPropertyDescriptor(globalThis, "DatabaseQuery")
        // Vitest runs finished hooks in reverse registration order.
        onTestFinished(() => {
            try {
                expect(Object.getOwnPropertyDescriptor(globalThis, "DatabaseQuery")).toEqual(original)
            }
            finally {
                vi.unstubAllGlobals()
            }
        })

        const calls = stubDatabaseQuery({ queryValue: ({ parameters }) => parameters.limit })
        const query = new DatabaseQuery()
            .addSql("RETURN $limit;")
            .addArray("items", [{ post: "post:fixture" }, { post: "malformed" }], ["post"])
            .addParameter("limit", 1)

        await expect(query.queryValue()).resolves.toBe(1)
        query.addParameter("limit", 2)
        await expect(query.queryValue()).resolves.toBe(2)

        expect(calls.map(call => call.parameters.limit)).toEqual([1, 2])
        expect(calls[0]?.parameters.items).toEqual([{ post: new RecordId("post", "fixture") }, { post: "malformed" }])
    })
})

describe("DatabaseQuery typed parameters", () => {
    afterEach(() => {
        vi.unstubAllGlobals()
        vi.resetModules()
    })

    it("converts parseable object fields into record IDs and leaves other values for schema validation", async () => {
        vi.stubGlobal("createError", createError)
        vi.stubGlobal("parseRecordId", parseRecordId)
        vi.stubGlobal("useRuntimeConfig", () => ({}))

        const query = vi.fn().mockImplementation(() => ({
            collect: async () => [[]],
        }))
        const connection = {
            ready: Promise.resolve(),
            query,
        } as unknown as Surreal
        const { DatabaseQuery } = await import("../../server/utils/repos/DatabaseQuery")

        await new DatabaseQuery(connection)
            .addSql("RETURN $items;")
            .addArray("items", [
                { product: "product:valid", quantity: 1 },
                { product: "user:wrong_table", quantity: 1 },
                { product: "malformed", quantity: 1 },
                { quantity: 1 },
            ], ["product"])
            .execute()

        expect(query).toHaveBeenCalledWith("RETURN $items;", {
            items: [
                { product: new RecordId("product", "valid"), quantity: 1 },
                { product: new RecordId("user", "wrong_table"), quantity: 1 },
                { product: "malformed", quantity: 1 },
                { quantity: 1 },
            ],
        })
    })

    it("binds a duration string as a native duration without losing precision", async () => {
        vi.stubGlobal("useRuntimeConfig", () => ({}))
        const query = vi.fn().mockImplementation(() => ({ collect: async () => [[]] }))
        const connection = { ready: Promise.resolve(), query } as unknown as Surreal
        const { DatabaseQuery } = await import("../../server/utils/repos/DatabaseQuery")

        await new DatabaseQuery(connection)
            .addSql("RETURN $duration;")
            .addDuration("duration", "1d12h1ns")
            .execute()

        const duration: unknown = query.mock.calls[0]?.[1]?.duration
        expect(duration).toBeInstanceOf(Duration)
        if (!(duration instanceof Duration)) throw new Error("Missing native duration parameter.")
        expect(duration.nanoseconds).toBe(129_600_000_000_001n)
    })
})
