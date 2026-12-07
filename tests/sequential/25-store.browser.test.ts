import { expect, test } from "../utils/browser-fixtures"
import type { AppSettings } from "../../shared/types"
import { extractId } from "../../shared/utils/records"

test("shows the current token offers when checkout is enabled", async ({ authenticatedPage: page, authenticatedSession, apiUrl }) => {
    const headers = { Authorization: authenticatedSession.accessToken }
    const response = await page.request.get(apiUrl("/api/settings/default"), { headers })
    expect(response.ok()).toBe(true)
    const original = await response.json() as AppSettings
    const settingsId = extractId(original.id)
    if (!settingsId) throw new Error("App settings record has no ID.")

    const updateSettings = async (settings: AppSettings) => {
        const update = await page.request.post(apiUrl(`/api/admin/settings/${settingsId}/update`), {
            headers,
            data: settings,
        })
        expect(update.ok()).toBe(true)
    }

    try {
        await updateSettings({
            ...original,
            payments: {
                ...original.payments,
                checkout: { enabled: true },
            },
        })
        await page.goto("/store")

        const offers = page.getByRole("list", { name: "Token offers" }).getByRole("listitem")
        const expectedOffers = [
            { price: "$5.00", tokens: "1,024" },
            { price: "$10.00", tokens: "2,048" },
            { price: "$25.00", tokens: "5,120" },
            { price: "$50.00", tokens: "10,240" },
        ]

        await expect(offers).toHaveCount(expectedOffers.length)
        for (const [index, expected] of expectedOffers.entries()) {
            await expect(offers.nth(index)).toContainText(expected.price)
            await expect(offers.nth(index)).toContainText(expected.tokens)
        }
    }
    finally {
        await updateSettings(original)
    }
})
