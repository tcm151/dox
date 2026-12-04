import type { Registration } from "@@/shared/types"
import type { RegisterRequest } from "@@/shared/types/requests"
import { extractId } from "@@/shared/utils/records"
import { Validator } from "@@/shared/utils/Validator"
import { SettingsManager } from "@@/server/utils/SettingsManager"
import { sendEmail } from "@@/server/utils/email"
import { ReferralManager } from "@@/server/utils/repos/ReferralManager"
import { SessionManager } from "@@/server/utils/repos/SessionManager"
import { UserManager } from "@@/server/utils/repos/UserManager"

export class RegistrationManager {
    static async register(request: RegisterRequest): Promise<string> {
        const settings = await SettingsManager.get()
        const mode = settings.admin.registration.mode
        const hasInvitation = typeof request?.registration === "string" && request.registration.length > 0
        if (mode === "request" && !hasInvitation) {
            throw createError({ status: 403, message: "Registration is currently by request only.", statusText: "Registration is currently by request only." })
        }
        const requiresInvitation = mode === "invite" || (mode === "request" && hasInvitation)

        const validator = new Validator("Registration")
        validator.object(request, "body", (v, body) => {
            v.keys(body, ["email", "username", "password", "referral", "registration"])
            v.match(body.email, "user.email", "email")
            v.match(body.username, "user.name", "username")
            v.match(body.password, "user.password", "password")
            v.optional(body.referral, (v, referral) => v.string(referral, "referral"))
            v.optional(body.registration, (v, registration) => v.string(registration, "registration"))
            if (requiresInvitation) {
                v.string(body.registration, "registration")
                v.regex(body.registration, /^[\w-]+$/, "registration")
            }
        })
        validator.confirm()

        if (request.referral) {
            await ReferralManager.validateReferral(request.referral)
        }

        const registrationId = requiresInvitation ? `registration:${request.registration!}` : undefined
        const { user, account } = await UserManager.create(request.email, request.username, request.password, registrationId)
        
        if (request.referral) {
            await ReferralManager.claimReferral(user, request.referral)
        }
        const session = await SessionManager.add(account)
        return session.id
    }

    static async requestAccess(email: string, message?: string): Promise<void> {
        const settings = await SettingsManager.get()
        if (settings.admin.registration.mode !== "request") {
            throw createError({ status: 403, message: "Registration requests are not enabled.", statusText: "Registration requests are not enabled." })
        }

        const validator = new Validator("RegistrationRequest")
        validator.match(email, "user.email", "body.email")
        validator.optional(message, (v, value) => v.string(value, "body.message", { maxLength: 2000 }))
        validator.confirm()

        await new DatabaseQuery()
            .addSql(`
                LET $pending = (
                    SELECT VALUE id
                    FROM ONLY registration
                    WHERE string::lowercase(email) = string::lowercase($email) AND status = "pending"
                    LIMIT 1
                );
                IF $pending != NONE {
                    fn::http(409, "A request for this email is already pending.");
                };
                CREATE ONLY registration SET
                    email = $email,
                    message = $message,
                    status = "pending";
            `)
            .addTransaction()
            .addParameter("email", email)
            .addParameter("message", message)
            .execute()
    }

    static async validateInvitation(code: string): Promise<{ email: string }> {
        const validator = new Validator("Registration")
        validator.string(code, "registration")
        validator.regex(code, /^[\w-]+$/, "registration")
        validator.confirm()

        return await new DatabaseQuery()
            .addSql(`
                LET $entry = (
                    SELECT email, status, expired
                    FROM ONLY $registration
                    LIMIT 1
                );
                IF $entry = NONE {
                    fn::http(404, "Invitation is invalid or expired.");
                };
                IF $entry.status != "invited" OR $entry.expired {
                    fn::http(404, "Invitation is invalid or expired.");
                };
                RETURN { email: $entry.email };
            `)
            .addTransaction()
            .addRecord("registration", `registration:${code}`)
            .queryValue<{ email: string }>()
    }

    static async list(): Promise<Registration[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, email, message, status, createdAt, expiresAt, expired, redeemedAt
                FROM registration
                ORDER BY createdAt DESC
            `)
            .queryAll<Registration>()
    }

    static async issueInvite(email: string, adminId: string): Promise<{ id: string, email: string }> {
        const validator = new Validator("RegistrationInvite")
        validator.match(email, "user.email", "body.email")
        validator.confirm()

        const settings = await SettingsManager.get()
        const inviteExpiry = settings.admin.registration.inviteExpiry || undefined

        const invite = await new DatabaseQuery()
            .addSql(`
                LET $entry = (
                    CREATE ONLY registration SET
                        email = $recipient,
                        status = "invited",
                        invitedAt = time::now(),
                        expiresAfter = IF $expiry = NONE THEN NONE ELSE type::duration($expiry) END
                );
                CREATE moderatorLog SET
                    actor = $admin,
                    action = "registration.invited",
                    target = $entry.id,
                    details = { status: { after: "invited" } };

                RETURN { id: $entry.id, email: $entry.email };
            `)
            .addTransaction()
            .addParameter("recipient", email)
            .addRecord("admin", adminId)
            .addParameter("expiry", inviteExpiry)
            .queryValue<{ id: string, email: string }>()

        const code = extractId(invite.id)
        if (!code) {
            throw createError({ status: 500, message: "Failed to generate an invitation token.", statusText: "Failed to generate an invitation token." })
        }
        await this.sendInvitation(invite.id, invite.email, code, adminId)
        return invite
    }

    static async approveRequest(id: string, adminId: string): Promise<{ id: string, email: string }> {
        const code = id
        const settings = await SettingsManager.get()
        const inviteExpiry = settings.admin.registration.inviteExpiry || undefined

        const invite = await new DatabaseQuery()
            .addSql(`
                LET $request = (
                    SELECT id, email, status
                    FROM ONLY $registration
                    LIMIT 1
                );
                IF $request = NONE {
                    fn::http(404, "Registration request not found.");
                };
                IF $request.status != "pending" {
                    fn::http(409, "This registration request is no longer pending.");
                };
                LET $entry = (
                    UPDATE ONLY $registration SET
                        status = "invited",
                        invitedAt = time::now(),
                        expiresAfter = IF $expiry = NONE THEN NONE ELSE type::duration($expiry) END
                    WHERE status = "pending"
                    RETURN AFTER
                );
                IF $entry = NONE {
                    fn::http(409, "This registration request is no longer pending.");
                };
                CREATE moderatorLog SET
                    actor = $admin,
                    action = "registration.approved",
                    target = $entry.id,
                    details = { status: { before: "pending", after: "invited" } };

                RETURN { id: $entry.id, email: $request.email };
            `)
            .addTransaction()
            .addRecord("registration", `registration:${id}`)
            .addRecord("admin", adminId)
            .addParameter("expiry", inviteExpiry)
            .queryValue<{ id: string, email: string }>()

        await this.sendInvitation(invite.id, invite.email, code, adminId)
        return invite
    }

    static async rejectRequest(id: string, adminId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                LET $entry = (
                    UPDATE ONLY $registration SET
                        status = "rejected"
                    WHERE status = "pending"
                    RETURN AFTER
                );
                IF $entry = NONE {
                    fn::http(409, "This registration request is no longer pending.");
                };
                CREATE moderatorLog SET
                    actor = $admin,
                    action = "registration.rejected",
                    target = $entry.id,
                    details = { status: { before: "pending", after: "rejected" } };
            `)
            .addTransaction()
            .addRecord("registration", `registration:${id}`)
            .addRecord("admin", adminId)
            .execute()
    }

    static async revokeInvite(id: string, adminId: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                LET $entry = (
                    UPDATE ONLY $registration SET
                        status = "revoked"
                    WHERE status = "invited"
                    RETURN AFTER
                );
                IF $entry = NONE {
                    fn::http(409, "This invitation is no longer active.");
                };
                CREATE moderatorLog SET
                    actor = $admin,
                    action = "registration.revoked",
                    target = $entry.id,
                    details = { status: { before: "invited", after: "revoked" } };
            `)
            .addTransaction()
            .addRecord("registration", `registration:${id}`)
            .addRecord("admin", adminId)
            .execute()
    }

    private static async createInvitationEmail(code: string) {
        const { public: { baseUrl } } = useRuntimeConfig()
        const link = `${baseUrl}/register?registration=${encodeURIComponent(code)}`
        let html = await useStorage("assets:server").getItem("templates/registration-invitation.html") as string
        html = html.replace("{{registrationLink}}", link)
        return {
            text: `You have been invited to register. Complete your registration here: ${link}`,
            html,
        }
    }

    private static async sendInvitation(registrationId: string, recipient: string, code: string, adminId: string) {
        try {
            const message = await this.createInvitationEmail(code)
            await sendEmail({
                recipient,
                subject: "Registration invitation",
                ...message,
            })
        }
        catch (error) {
            console.error("Failed to send registration invitation email.", { registration: registrationId, error })
            try {
                await new DatabaseQuery()
                    .addSql(`
                    LET $entry = (
                        UPDATE ONLY $registration SET status = "revoked"
                        WHERE status = "invited"
                        RETURN AFTER
                    );
                    IF $entry != NONE {
                        CREATE moderatorLog SET
                            actor = $admin,
                            action = "registration.invitation.email_failed",
                            target = $entry.id,
                            details = {
                                status: { before: "invited", after: "revoked" },
                                delivery: "failed"
                            };
                    };
                    `)
                    .addTransaction()
                    .addRecord("registration", registrationId)
                    .addRecord("admin", adminId)
                    .execute()
            }
            catch (revokeError) {
                console.error("Failed to revoke registration invitation after email delivery failed.", {
                    registration: registrationId,
                    error: revokeError,
                })
            }
            throw createError({
                status: 503,
                message: "Invitation email could not be sent. Issue a replacement invitation to retry.",
                statusText: "Invitation email could not be sent. Issue a replacement invitation to retry.",
            })
        }
    }
}
