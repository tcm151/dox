import { createError } from "h3"
import { afterEach, describe, expect, it, vi } from "vitest"
import { RecordId, type Surreal } from "surrealdb"
import { parseRecordId } from "../../shared/utils/records"

describe("DatabaseQuery record parameters", () => {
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
})
