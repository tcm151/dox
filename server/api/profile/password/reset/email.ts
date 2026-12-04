export default defineEventHandler(async (event) => {
    const { id } = await readBody<{ id: string }>(event)
    const resetId = `passwordReset:${id}`

    if (typeof id !== "string" || !id || parseRecordId(resetId)?.table !== "passwordReset") {
        throw createError({
            status: 400,
            message: "Invalid reset request.",
            statusText: "Invalid reset request.",
        })
    }

    setResponseHeader(event, "Cache-Control", "no-store")

    return await new DatabaseQuery()
        .addSql(`
            IF !record::exists($reset) {
                fn::http(400, "Invalid reset request.");
            };
            IF $reset.expired {
                fn::http(410, "Reset period has expired, please try again and complete within 15 minutes.");
            };
            IF $reset.used {
                fn::http(409, "This password reset has already been used.");
            };
            IF !record::exists($reset.account) {
                fn::http(400, "Password reset account is unavailable.");
            };
            RETURN { email: $reset.account.email };
        `)
        .addTransaction()
        .addRecord("reset", resetId)
        .queryValue<{ email: string }>()
})
