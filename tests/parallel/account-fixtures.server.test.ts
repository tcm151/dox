import { expect, it } from "vitest"
import {
    cleanupTemporaryAccounts,
    createTemporaryAccount,
    grabUser,
    type TTemporaryAccount,
    uniqueTestIp,
} from "../utils/test-server"

const admin = await grabUser("admin")
const password = "TemporaryAccountFixtureTest-password"

async function getAccountRecords(account: TTemporaryAccount) {
    const [users, accounts, sessions, settings] = await Promise.all([
        admin.query<Array<Array<string>>>(`SELECT VALUE id FROM user WHERE id = ${account.user.id};`),
        admin.query<Array<Array<string>>>(`SELECT VALUE id FROM account WHERE user = ${account.user.id};`),
        admin.query<Array<Array<string>>>(`SELECT VALUE id FROM session WHERE id = ${account.accessToken};`),
        admin.query<Array<Array<string>>>(`SELECT VALUE id FROM userSettings WHERE user = ${account.user.id};`),
    ])

    return {
        users: users.flat(),
        accounts: accounts.flat(),
        sessions: sessions.flat(),
        settings: settings.flat(),
    }
}

it("cleans only its own records when temporary accounts are created concurrently", async () => {
    const ownedAccounts: TTemporaryAccount[] = []

    try {
        const creations = [
            createTemporaryAccount("Fixture", password, uniqueTestIp()).then((account) => {
                ownedAccounts.push(account)
                return account
            }),
            createTemporaryAccount("Fixture", password, uniqueTestIp()).then((account) => {
                ownedAccounts.push(account)
                return account
            }),
        ]
        const results = await Promise.allSettled(creations)
        const errors = results.flatMap(result => result.status === "rejected" ? [result.reason] : [])
        if (errors.length > 0) throw new AggregateError(errors, "Failed to create concurrent temporary accounts.")

        const createdAccounts = results.map((result) => {
            if (result.status !== "fulfilled") {
                throw new Error("Temporary account creation did not complete.")
            }
            return result.value
        })
        const [owner, other] = createdAccounts

        expect(owner.user.id).not.toBe(other.user.id)
        expect(owner.user.name).not.toBe(other.user.name)
        expect(owner.user.roles).toEqual([])
        expect(owner.user.traits).not.toContain("confirmed")
        await Promise.all([owner.fetch("/api/profile/settings"), other.fetch("/api/profile/settings")])
        const ownerRecords = await getAccountRecords(owner)
        const otherRecords = await getAccountRecords(other)
        expect(ownerRecords.users).toEqual([owner.user.id])
        expect(ownerRecords.accounts).toHaveLength(1)
        expect(ownerRecords.sessions).toEqual([owner.accessToken])
        expect(ownerRecords.settings).toHaveLength(1)
        expect(otherRecords.users).toEqual([other.user.id])
        expect(otherRecords.accounts).toHaveLength(1)
        expect(otherRecords.sessions).toEqual([other.accessToken])
        expect(otherRecords.settings).toHaveLength(1)

        await owner.cleanup()
        await owner.cleanup()
        expect(await getAccountRecords(owner)).toEqual({
            users: [],
            accounts: [],
            sessions: [],
            settings: [],
        })
        const remainingRecords = await getAccountRecords(other)
        expect(remainingRecords.users).toEqual([other.user.id])
        expect(remainingRecords.accounts).toHaveLength(1)
        expect(remainingRecords.sessions).toEqual([other.accessToken])
        expect(remainingRecords.settings).toHaveLength(1)
    }
    finally {
        await cleanupTemporaryAccounts(ownedAccounts)
    }
})
