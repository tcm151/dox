import { describe, expect, it } from "vitest"
import { extractId } from "../../shared/utils/records"
import { expectStatus, fetch, grabExampleServer, grabUser } from "../utils/test-server"
import { uniqueTestId } from "../utils/test-data"

const admin = await grabUser("admin")
const member = (await grabExampleServer("default")).users.sampleUser03

function recordSql(recordId: string) {
    if (!/^([a-zA-Z][A-Za-z0-9_]*):([A-Za-z0-9_-]+)$/.test(recordId)) {
        throw new Error(`Invalid test record ID: ${recordId}`)
    }
    return recordId
}

describe("Stored Checkout diagnostics", () => {
    it("requires developer access and leaves local payment state unchanged", async () => {
        const checkoutId = `checkout:diagnostic${uniqueTestId(12)}`
        const checkoutRecord = recordSql(checkoutId)
        const path = `/api/admin/payments/checkouts/${extractId(checkoutId)}/status`

        await admin.query(`
            CREATE ONLY ${checkoutRecord} SET
                user = ${recordSql(admin.user.id)},
                provider = {},
                mode = "payment",
                items = [{ name: "Diagnostic test", price: 500, quantity: 1, status: "pending" }],
                status = "creating",
                currency = "cad";
        `)

        try {
            const [[beforeCheckout]] = await admin.query<{ id: string, status: string, provider: object }[][]>(`
                SELECT id, status, provider FROM ${checkoutRecord} LIMIT 1
            `)
            const [[beforeEventCount]] = await admin.query<{ count: number }[][]>(`
                SELECT count() AS count FROM paymentEvent WHERE checkout = ${checkoutRecord} GROUP ALL
            `)
            const [[beforeHistoryCount]] = await admin.query<{ count: number }[][]>(`
                SELECT count() AS count FROM paymentHistory WHERE target = ${checkoutRecord} GROUP ALL
            `)

            expectStatus(await fetch(path), 401, "anonymous Checkout diagnostic access")
            expectStatus(await member.fetchRaw(path), 403, "member Checkout diagnostic access")

            const response = await admin.fetchRaw<{
                local: { checkoutId: string, checkoutStatus: string, mode: string }
                provider: null
                finding: string
                nextAction: string
            }>(path)
            expectStatus(response, 200, "developer Checkout diagnostic")
            expect(response._data).toMatchObject({
                local: {
                    checkoutId,
                    checkoutStatus: "creating",
                    mode: "payment",
                },
                provider: null,
                finding: "no_provider_session",
                nextAction: "review_checkout_record",
            })

            const [[afterCheckout]] = await admin.query<{ id: string, status: string, provider: object }[][]>(`
                SELECT id, status, provider FROM ${checkoutRecord} LIMIT 1
            `)
            const [[afterEventCount]] = await admin.query<{ count: number }[][]>(`
                SELECT count() AS count FROM paymentEvent WHERE checkout = ${checkoutRecord} GROUP ALL
            `)
            const [[afterHistoryCount]] = await admin.query<{ count: number }[][]>(`
                SELECT count() AS count FROM paymentHistory WHERE target = ${checkoutRecord} GROUP ALL
            `)

            expect(afterCheckout).toEqual(beforeCheckout)
            expect(afterEventCount?.count).toBe(beforeEventCount?.count)
            expect(afterHistoryCount?.count).toBe(beforeHistoryCount?.count)
        }
        finally {
            await admin.query(`
                DELETE paymentHistory WHERE target = ${checkoutRecord};
                DELETE paymentEvent WHERE checkout = ${checkoutRecord};
                DELETE ${checkoutRecord};
            `)
        }
    })
})
