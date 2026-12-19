import { ReferralManager } from "@@/server/utils/repos/ReferralManager"
import { RequestValidator } from "@@/server/utils/repos/RequestValidator"

export default defineEventHandler(async (event) => {
    const auth = await authenticateRequest(event)
    await SettingsManager.canUseTokens()

    const body = await readBody<{ referral: string }>(event)

    new RequestValidator("ReferralClaim", body)
        .keys(body, ["referral"])
        .string(body.referral, "referral")
        .confirm()

    return await ReferralManager.claimReferral(auth, body.referral)
})
