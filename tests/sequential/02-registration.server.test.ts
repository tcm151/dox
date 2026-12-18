import { randomBytes, randomUUID } from "node:crypto"
import { describe, expect } from "vitest"
import { extractId } from "../../shared/utils/records"
import type { AppSettings, Registration } from "../../shared/types"
import { expectStatus, fetch, grabUser, uniqueTestIp } from "../utils/test-server"
import { test as it } from "../utils/vitest-fixtures"

const admin = await grabUser("admin")

function register(email: string, username: string, registration?: string) {
    return fetch("/api/user/register", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-Forwarded-For": uniqueTestIp(),
        },
        body: JSON.stringify({
            username,
            email,
            password: "Registration-test-password",
            registration,
        }),
    })
}

function createInvitationCode() {
    return randomBytes(32).toString("hex")
}

function sqlValues(values: string[]) {
    return `[${values.map(value => JSON.stringify(value)).join(", ")}]`
}

async function cleanupTestData(emails: string[], usernames: string[]) {
    await admin.query(`
        DELETE moderatorLog WHERE target IN (SELECT VALUE id FROM registration WHERE email IN ${sqlValues(emails)});
        DELETE moderatorLog WHERE actor IN (SELECT VALUE user FROM account WHERE email IN ${sqlValues(emails)});
        DELETE registration WHERE email IN ${sqlValues(emails)};
        DELETE session WHERE account IN (SELECT VALUE id FROM account WHERE email IN ${sqlValues(emails)});
        DELETE userSettings WHERE user IN (SELECT VALUE user FROM account WHERE email IN ${sqlValues(emails)});
        DELETE account WHERE email IN ${sqlValues(emails)};
        DELETE user WHERE name IN ${sqlValues(usernames)};
    `)
}

describe("registration workflows", () => {
    it("rejects malformed registration fields before creating an account or issuing a session", async () => {
        const suffix = randomUUID().replaceAll("-", "").slice(0, 12)
        const username = `Invalid name ${suffix}`
        const email = `invalid ${suffix}@example.invalid`

        try {
            const response = await fetch("/api/user/register", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "X-Forwarded-For": uniqueTestIp(),
                },
                body: JSON.stringify({ username, email, password: "short" }),
            })
            expectStatus(response, 400, "malformed registration")
            expect(response.headers.has("set-cookie")).toBe(false)
            expect(await response.json()).toMatchObject({
                message: "email: Invalid user.email. username: Invalid user.name. password: Invalid user.password",
            })

            const records = await admin.query<Array<Array<{ id: string }>>>(`
                SELECT id FROM user WHERE name = ${JSON.stringify(username)};
                SELECT id FROM account WHERE email = ${JSON.stringify(email)};
            `)
            expect(records).toEqual([[], []])
        }
        finally {
            await cleanupTestData([email], [username])
        }
    })

    it("keeps public registration available by default", async () => {
        const originalSettings = await admin.fetch<AppSettings>("/api/settings/default")
        expect(originalSettings.admin.registration.mode).toBe("public")
        expect(originalSettings.admin.access.private).toBe(false)

        const suffix = randomUUID().replaceAll("-", "")
        const username = `PublicRegistration${suffix.slice(0, 12)}`
        const email = `${username.toLowerCase()}@example.invalid`

        try {
            const response = await register(email, username)
            expectStatus(response, 200, "public registration")
            expect(response.headers.get("set-cookie")).toMatch(/cf_session=.*;\s*HttpOnly/i)

            const createdUsers = await admin.query<Array<Array<{ id: string }>>>(
                `SELECT id FROM user WHERE name = "${username}";`,
            )
            expect(createdUsers[0]).toHaveLength(1)
        }
        finally {
            await cleanupTestData([email], [username])
        }
    })

    it("collects requests and rejects direct registration in request mode", async ({ appSettings }) => {
        const originalSettings = appSettings.original
        const updatedSettings: AppSettings = {
            ...originalSettings,
            admin: {
                ...originalSettings.admin,
                access: { ...originalSettings.admin.access, private: true },
                registration: {
                    mode: "request",
                    inviteExpiry: "30d",
                },
            },
        }
        const suffix = randomUUID().replaceAll("-", "")
        const requestEmail = `request-${suffix}@example.invalid`
        const requestWithoutMessageEmail = `request-empty-${suffix}@example.invalid`
        const memberEmail = `member-${suffix}@example.invalid`
        const directInviteEmail = `direct-invite-${suffix}@example.invalid`
        const directUsername = `RequestDirect${suffix.slice(0, 12)}`
        const memberUsername = `RequestMember${suffix.slice(0, 12)}`
        const directInviteUsername = `RequestInvite${suffix.slice(0, 12)}`
        const manualInviteEmail = `manual-${suffix}@example.invalid`
        const expiringInviteEmail = `manual-expiring-${suffix}@example.invalid`
        const directInvitation = createInvitationCode()
        const directInvitationId = `registration:${directInvitation}`

        try {
            const memberRegistration = await register(memberEmail, memberUsername)
            expectStatus(memberRegistration, 200, "create non-admin registration test user")
            const memberToken = await memberRegistration.text()
            const memberHeaders = { Authorization: memberToken }

            expectStatus(await appSettings.update(updatedSettings), 200)

            const deniedRegistration = await register(requestEmail, directUsername)
            expectStatus(deniedRegistration, 403)

            const invalidCode = await fetch("/api/registration/validate", {
                method: "POST",
                headers: { "Content-Type": "application/json", "X-Forwarded-For": uniqueTestIp() },
                body: JSON.stringify({ registration: null }),
            })
            expectStatus(invalidCode, 400)
            expect(await invalidCode.json()).toMatchObject({ message: expect.stringContaining("registration: must be a string") })

            await admin.query(`
                CREATE ONLY ${directInvitationId} SET
                    email = "${directInviteEmail}",
                    status = "invited",
                    invitedAt = time::now(),
                    expiresAfter = type::duration("30d");
            `)
            const validationResponse = await fetch("/api/registration/validate", {
                method: "POST",
                headers: { "Content-Type": "application/json", "X-Forwarded-For": uniqueTestIp() },
                body: JSON.stringify({ registration: directInvitation }),
            })
            expectStatus(validationResponse, 200)
            expect(await validationResponse.json()).toEqual({ email: directInviteEmail })

            const directInviteResponse = await register(directInviteEmail, directInviteUsername, directInvitation)
            expectStatus(directInviteResponse, 200, "redeem a direct invitation in request mode")
            const redeemedDirectInvite = await admin.query<Array<Array<{ status: string }>>>(
                `SELECT status FROM ${directInvitationId};`,
            )
            expect(redeemedDirectInvite[0]?.[0]?.status).toBe("redeemed")
            const redeemedValidationResponse = await fetch("/api/registration/validate", {
                method: "POST",
                headers: { "Content-Type": "application/json", "X-Forwarded-For": uniqueTestIp() },
                body: JSON.stringify({ registration: directInvitation }),
            })
            expectStatus(redeemedValidationResponse, 404)

            const requestResponse = await fetch("/api/registration/request", {
                method: "POST",
                headers: { "Content-Type": "application/json", "X-Forwarded-For": uniqueTestIp() },
                body: JSON.stringify({ email: requestEmail, message: "I would like to join." }),
            })
            expectStatus(requestResponse, 204)

            const duplicateResponse = await fetch("/api/registration/request", {
                method: "POST",
                headers: { "Content-Type": "application/json", "X-Forwarded-For": uniqueTestIp() },
                body: JSON.stringify({ email: requestEmail.replace("request-", "REQUEST-") }),
            })
            expectStatus(duplicateResponse, 409)

            const requestWithoutMessageResponse = await fetch("/api/registration/request", {
                method: "POST",
                headers: { "Content-Type": "application/json", "X-Forwarded-For": uniqueTestIp() },
                body: JSON.stringify({ email: requestWithoutMessageEmail }),
            })
            expectStatus(requestWithoutMessageResponse, 204)
            const noMessageRequests = await admin.query<Array<Array<{ id: string }>>>(
                `SELECT id FROM registration WHERE email = "${requestWithoutMessageEmail}";`,
            )
            const noMessageRequest = noMessageRequests[0]?.[0]
            if (!noMessageRequest) throw new Error("The registration request without a message was not created.")
            const messageIsNone = await admin.query<Array<Array<boolean>>>(
                `SELECT VALUE message = NONE FROM registration WHERE email = "${requestWithoutMessageEmail}";`,
            )
            expect(messageIsNone[0]).toEqual([true])

            const requests = await admin.query<Array<Array<{ id: string, status: string, message: string }>>>(
                `SELECT id, status, message FROM registration WHERE email = "${requestEmail}";`,
            )
            const request = requests[0]?.[0]
            expect(request).toMatchObject({ status: "pending", message: "I would like to join." })
            if (!request) throw new Error("The registration request was not created.")

            expectStatus(await fetch("/api/admin/registration", { headers: memberHeaders }), 403)
            expectStatus(await fetch(`/api/admin/registration/${extractId(request.id)}/approve`, {
                method: "POST",
                headers: memberHeaders,
            }), 403)
            expectStatus(await fetch("/api/admin/registration/invite", {
                method: "POST",
                headers: { ...memberHeaders, "Content-Type": "application/json" },
                body: JSON.stringify({ email: manualInviteEmail }),
            }), 403)

            const approvalResponse = await admin.fetchRaw(
                `/api/admin/registration/${extractId(request.id)}/approve`,
                { method: "POST" },
            )
            expectStatus(approvalResponse, 503)

            const approvedRequest = await admin.query<Array<Array<{ status: string }>>>(
                `SELECT status FROM registration WHERE id = ${request.id};`,
            )
            expect(approvedRequest[0]?.[0]?.status).toBe("revoked")
            const approvalLog = await admin.query<Array<Array<{ action: string }>>>(
                `SELECT action FROM moderatorLog WHERE target = ${request.id};`,
            )
            expect(approvalLog[0]?.map(entry => entry.action)).toEqual(expect.arrayContaining([
                "registration.approved",
                "registration.invitation.email_failed",
            ]))

            const list = await admin.fetch<Registration[]>("/api/admin/registration")
            const listedRequest = list.find(entry => entry.id === request.id)
            expect(listedRequest?.status).toBe("revoked")
            expect(extractId(listedRequest?.id)).toMatch(/^[\w-]+$/)

            const expiringInviteResponse = await admin.fetchRaw("/api/admin/registration/invite", {
                method: "POST",
                body: { email: expiringInviteEmail },
            })
            expectStatus(expiringInviteResponse, 503)

            const noExpirySettings: AppSettings = {
                ...updatedSettings,
                admin: {
                    ...updatedSettings.admin,
                    registration: {
                        ...updatedSettings.admin.registration,
                        inviteExpiry: "",
                    },
                },
            }
            expectStatus(await appSettings.update(noExpirySettings), 200)

            const originalDeadlines = await admin.query<boolean[][]>(`
                SELECT VALUE expiresAt = invitedAt + type::duration("30d")
                FROM registration WHERE email IN ${sqlValues([requestEmail, expiringInviteEmail])};
            `)
            expect(originalDeadlines[0]).toEqual([true, true])

            const noExpiryApprovalResponse = await admin.fetchRaw(
                `/api/admin/registration/${extractId(noMessageRequest.id)}/approve`,
                { method: "POST" },
            )
            expectStatus(noExpiryApprovalResponse, 503)
            const noExpiryApproval = await admin.query<Array<Array<{ status: string, expiresAt?: string | null }>>>(
                `SELECT status, expiresAt FROM registration WHERE id = ${noMessageRequest.id};`,
            )
            expect(noExpiryApproval[0]?.[0]).toMatchObject({ status: "revoked" })
            expect(noExpiryApproval[0]?.[0]?.expiresAt ?? null).toBeNull()

            const manualInviteResponse = await admin.fetchRaw("/api/admin/registration/invite", {
                method: "POST",
                body: { email: manualInviteEmail },
            })
            expectStatus(manualInviteResponse, 503)
            const manualInvites = await admin.query<Array<Array<{ id: string, status: string }>>>(
                `SELECT id, status FROM registration WHERE email = "${manualInviteEmail}";`,
            )
            expect(manualInvites[0]?.[0]?.status).toBe("revoked")
            expect(extractId(manualInvites[0]?.[0]?.id)).toMatch(/^[\w-]+$/)
            const manualInviteExpiryIsNone = await admin.query<Array<Array<boolean>>>(
                `SELECT VALUE expiresAt = NONE FROM registration WHERE email = "${manualInviteEmail}";`,
            )
            expect(manualInviteExpiryIsNone[0]).toEqual([true])
            const inviteLog = await admin.query<Array<Array<{ action: string }>>>(
                `SELECT action FROM moderatorLog WHERE target = ${manualInvites[0]?.[0]?.id};`,
            )
            expect(inviteLog[0]?.map(entry => entry.action)).toEqual(expect.arrayContaining([
                "registration.invited",
                "registration.invitation.email_failed",
            ]))

            const directUsers = await admin.query<Array<Array<{ id: string }>>>(
                `SELECT id FROM user WHERE name = "${directUsername}";`,
            )
            expect(directUsers[0]).toEqual([])
        }
        finally {
            try {
                await appSettings.restore()
            }
            finally {
                await cleanupTestData(
                    [requestEmail, requestWithoutMessageEmail, memberEmail, directInviteEmail, manualInviteEmail, expiringInviteEmail],
                    [directUsername, memberUsername, directInviteUsername],
                )
            }
        }
    })

    it("redeems invitation codes once, atomically, and only for the invited email", async ({ appSettings }) => {
        const originalSettings = appSettings.original
        const inviteSettings: AppSettings = {
            ...originalSettings,
            admin: {
                ...originalSettings.admin,
                access: { ...originalSettings.admin.access, private: true },
                registration: {
                    mode: "invite",
                    inviteExpiry: "30d",
                },
            },
        }
        const suffix = randomUUID().replaceAll("-", "")
        const email = `invite-${suffix}@example.invalid`
        const username = `InviteUser${suffix.slice(0, 12)}`
        const generatedIdEmail = `generated-id-${suffix}@example.invalid`
        const generatedIdUsername = `GeneratedId${suffix.slice(0, 12)}`
        const wrongEmailUsername = `InviteWrong${suffix.slice(0, 12)}`
        const expiredEmail = `expired-${suffix}@example.invalid`
        const expiredUsername = `ExpiredInvite${suffix.slice(0, 12)}`
        const concurrentEmail = `concurrent-${suffix}@example.invalid`
        const concurrentUsernames = [`ConcurrentA${suffix.slice(0, 10)}`, `ConcurrentB${suffix.slice(0, 10)}`]
        const invitation = createInvitationCode()
        const expiredInvitation = createInvitationCode()
        const concurrentInvitation = createInvitationCode()
        const invitationId = `registration:${invitation}`
        const expiredInvitationId = `registration:${expiredInvitation}`
        const concurrentInvitationId = `registration:${concurrentInvitation}`

        try {
            expectStatus(await appSettings.update(inviteSettings), 200)
            await admin.query(`
                CREATE ${invitationId} SET
                    email = "${email}",
                    status = "invited",
                    invitedAt = time::now(),
                    expiresAfter = type::duration("30d");
                CREATE ${expiredInvitationId} SET
                    email = "${expiredEmail}",
                    status = "invited",
                    invitedAt = time::now() - type::duration("31d"),
                    expiresAfter = type::duration("30d");
                CREATE ${concurrentInvitationId} SET
                    email = "${concurrentEmail}",
                    status = "invited",
                    invitedAt = time::now(),
                    expiresAfter = type::duration("30d");
            `)

            const wrongEmailResponse = await register(`wrong-${suffix}@example.invalid`, wrongEmailUsername, invitation)
            expectStatus(wrongEmailResponse, 400)

            const registrationResponse = await register(email, username, invitation)
            expectStatus(registrationResponse, 200, await registrationResponse.text())

            await admin.query(`
                CREATE ONLY registration SET
                    email = "${generatedIdEmail}",
                    status = "invited",
                    invitedAt = time::now(),
                    expiresAfter = type::duration("30d");
            `)
            const generatedIdInvites = await admin.query<Array<Array<{ id: string }>>>(
                `SELECT id FROM registration WHERE email = "${generatedIdEmail}";`,
            )
            const generatedIdCode = extractId(generatedIdInvites[0]?.[0]?.id)
            if (!generatedIdCode) throw new Error("The generated registration ID was not created.")
            expect(generatedIdCode).toMatch(/^[\w-]+$/)
            expectStatus(await register(generatedIdEmail, generatedIdUsername, generatedIdCode), 200)

            const redeemed = await admin.query<Array<Array<{ status: string, redeemedAt: string }>>>(
                `SELECT status, redeemedAt FROM ONLY ${invitationId};`,
            )
            expect(redeemed[0]?.status).toBe("redeemed")
            expect(redeemed[0]?.redeemedAt).toBeTruthy()

            const replayResponse = await register(email, `Replay${suffix.slice(0, 12)}`, invitation)
            expectStatus(replayResponse, 400)

            expectStatus(await register(expiredEmail, expiredUsername, expiredInvitation), 400)

            const concurrentResponses = await Promise.all(concurrentUsernames.map(name =>
                register(concurrentEmail, name, concurrentInvitation),
            ))
            expect(concurrentResponses.filter(response => response.status === 200)).toHaveLength(1)
            expect(concurrentResponses.filter(response => response.status === 400 || response.status === 409)).toHaveLength(1)

            const concurrentUsers = await admin.query<Array<Array<{ id: string, name: string }>>>(
                `SELECT id, name FROM user WHERE name IN ${sqlValues(concurrentUsernames)};`,
            )
            expect(concurrentUsers[0]).toHaveLength(1)

            const listed = await admin.fetch<Registration[]>("/api/admin/registration")
            const listedInvite = listed.find(entry => entry.id === invitationId)
            const listedExpiredInvite = listed.find(entry => entry.id === expiredInvitationId)
            expect(listedInvite?.status).toBe("redeemed")
            expect(listedExpiredInvite?.expired).toBe(true)
            const redemptionLog = await admin.query<Array<Array<{ action: string }>>>(
                `SELECT action FROM moderatorLog WHERE target = ${invitationId};`,
            )
            expect(redemptionLog[0]?.map(entry => entry.action)).toContain("registration.redeemed")
        }
        finally {
            try {
                await appSettings.restore()
            }
            finally {
                await cleanupTestData(
                    [email, generatedIdEmail, `wrong-${suffix}@example.invalid`, expiredEmail, concurrentEmail],
                    [username, generatedIdUsername, wrongEmailUsername, expiredUsername, ...concurrentUsernames, `Replay${suffix.slice(0, 12)}`],
                )
            }
        }
    })
})
