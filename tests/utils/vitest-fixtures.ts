import { test as base } from "vitest"
import type { AppSettings } from "../../shared/types"
import { extractId } from "../../shared/utils/records"
import {
    cleanupTemporaryAccounts,
    createTemporaryAccount,
    expectStatus,
    grabUser,
    type TTemporaryAccount,
} from "./test-server"

const testWithTemporaryAccounts = base.extend("temporaryAccounts", async ({}, { onCleanup }) => {
    const accounts: TTemporaryAccount[] = []
    onCleanup(() => cleanupTemporaryAccounts(accounts))

    return {
        accounts,
        // TODO add comments to limit prefix length to supported values
        create: async (prefix: string, password: string, clientIp?: string) => {
            const account = await createTemporaryAccount(prefix, password, clientIp)
            accounts.push(account)
            return account
        },
    }
})

export const test = testWithTemporaryAccounts.extend("appSettings", async ({}, { onCleanup }) => {
    const admin = await grabUser("admin")
    const original = await admin.fetch<AppSettings>("/api/settings/default")
    const settingsId = extractId(original.id)
    if (!settingsId) throw new Error("App settings record has no ID.")

    let needsRestore = false
    const update = (settings: AppSettings) => {
        needsRestore = true
        return admin.fetchRaw(`/api/admin/settings/${settingsId}/update`, {
            method: "POST",
            body: settings,
        })
    }
    const restore = async () => {
        if (!needsRestore) return

        expectStatus(await update(original), 200, "restore app settings")
        needsRestore = false
    }

    onCleanup(restore)
    return { original, update, restore }
})
