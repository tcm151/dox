import { expect } from "vitest"
import type { Publication } from "../../shared/types"
import { expectStatus, fetch, grabUser } from "../utils/test-server"
import { uniqueTestId } from "../utils/test-data"
import { test as testWithSettings } from "../utils/vitest-fixtures"

const admin = await grabUser("admin")

testWithSettings("creates and reads the single admin-owned publication", async ({ temporaryAccounts }) => {
    const member = await temporaryAccounts.create("PubViewer", `Test${uniqueTestId(12)}!`)
    const name = `Test publication ${uniqueTestId(8)}`
    let created = false

    try {
        expect(await admin.fetch<Publication | undefined>("/api/admin/publication")).toBeUndefined()
        expectStatus(await fetch("/api/admin/publication"), 401)
        expectStatus(await fetch("/api/admin/publication/create", { method: "POST", body: { name } }), 401)
        expectStatus(await member.fetchRaw("/api/admin/publication"), 403)
        expectStatus(await member.fetchRaw("/api/admin/publication/create", { method: "POST", body: { name } }), 403)

        const invalid = await admin.fetchRaw("/api/admin/publication/create", {
            method: "POST",
            body: { name: "   " },
        })
        expectStatus(invalid, 400)

        const publication = await admin.fetch<Publication>("/api/admin/publication/create", {
            method: "POST",
            body: { name },
        })
        created = true
        expect(publication).toMatchObject({
            id: "publication:main",
            name,
            status: "active",
            owner: admin.user.id,
            contributors: [],
        })
        expect(await admin.fetch<Publication>("/api/admin/publication")).toMatchObject({
            id: publication.id,
            name,
            owner: admin.user.id,
        })

        const duplicate = await admin.fetchRaw("/api/admin/publication/create", {
            method: "POST",
            body: { name: `Another ${name}` },
        })
        expectStatus(duplicate, 409)
    }
    finally {
        if (created) await admin.query("DELETE publication:main;")
    }
})
