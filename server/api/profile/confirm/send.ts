import { AccountManager } from "@@/server/utils/repos/AccountManager"
import { rateLimiter } from "@@/server/utils/repos/RateLimiter"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    const account = getBearerSession(event).account
    const email = account.email

    if (!email) {
        throw createError({
            status: 401,
            statusText: "Unable to verify request email."
        })
    }

    if (auth.traits.includes("confirmed")) {
        throw createError({
            status: 409,
            statusText: "This account is already confirmed."
        })
    }

    const confirmationSendPath = "/api/profile/confirm/send"
    rateLimiter.enforce(event, [
        { key: account.id, path: confirmationSendPath, scope: "account" },
        { key: email.toLowerCase(), path: confirmationSendPath, scope: "recipient" },
    ])

    const { id: confirmationId, supportEmail } = await AccountManager.prepareConfirmation(account.id)

    const { public: { baseUrl } } = useRuntimeConfig()
    let template = await useStorage("assets:server").getItem("templates/confirm-account.html") as string
    template = template.replace("{{user.email}}", email)
    template = template.replace("{{user.name}}", auth.name)
    template = template.replace("{{confirmLink}}", `${baseUrl}/profile?confirmation=${confirmationId}`)
    template = template.replace("{{supportEmail}}", supportEmail)

    try {
        return await sendEmail({
            recipient: email,
            subject: `Confirm Account: ${email}`,
            text: "account verification.",
            html: template
        })
    }
    catch (error) {
        console.error("Failed to send account confirmation email.", error)
        const retryAfter = rateLimiter.setRetryAfter(event, [
            { key: account.id, path: confirmationSendPath, scope: "account" },
            { key: email.toLowerCase(), path: confirmationSendPath, scope: "recipient" },
        ])
        throw createError({
            status: 503,
            statusText: "Confirmation email could not be sent. Please wait before trying again.",
            data: { retryAfter }
        })
    }
})
