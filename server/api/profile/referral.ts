import { ReferralManager } from "@@/server/utils/repos/ReferralManager"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    await SettingsManager.canUseTokens()

    const { referral } = await readBody<{ referral?: string }>(event)

    if (!referral) {
        throw createError({
            status: 400,
            statusText: "Unable to validate referral claim."
        })
    }

    return await ReferralManager.claimReferral(auth, referral)
})
