import { isError } from "h3"
import type { User } from "@@/shared/types"
import { referralRewardTokens } from "@@/shared/utils/tokenEconomy"
import { NotificationManager } from "@@/server/utils/repos/NotificationManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export class ReferralManager {
    static async validateReferral(referral: string) {
        if (typeof referral !== "string" || referral.trim() === "") {
            throw createError({
                status: 400,
                statusText: "Enter a valid referral code."
            })
        }

        const recipient = `user:${referral.trim()}`
        if (!parseRecordId(recipient)) {
            throw createError({
                status: 400,
                statusText: "The referral code is invalid."
            })
        }

        const users = await new DatabaseQuery()
            .addSql(`
                SELECT VALUE id
                FROM user
                WHERE id = $recipient LIMIT 1;
            `)
            .addRecord("recipient", recipient)
            .queryAll<string>()

        if (users.length === 0) {
            throw createError({
                status: 400,
                statusText: "The referral code does not belong to an existing user."
            })
        }
    }

    static async claimReferral(user: User, referral: string): Promise<string> {
        await this.validateReferral(referral)
        const recipient = `user:${referral.trim()}`

        if (recipient === user.id) {
            throw createError({
                status: 400,
                statusText: "You cannot redeem your own referral code."
            })
        }

        await UserSettingsManager.isBlocked(user, recipient)

        const existingClaims = await new DatabaseQuery()
            .addSql(`
                SELECT VALUE id
                FROM referralClaim
                WHERE claimant = $claimant LIMIT 1;
            `)
            .addRecord("claimant", user.id)
            .queryAll<string>()

        if (existingClaims.length > 0) {
            return "already-claimed"
        }

        try {
            await new DatabaseQuery()
                .addSql(`
                    IF record::exists($recipient) AND $recipient != $claimant {
                        CREATE referralClaim SET
                            claimant = $claimant,
                            recipient = $recipient;
    
                        UPDATE $recipient SET
                            tokens += $reward;
                    };
                `)
                .addTransaction()
                .addRecord("recipient", recipient)
                .addRecord("claimant", user.id)
                .addParameter("reward", referralRewardTokens)
                .execute()
        }
        catch (error) {
            if (isError(error) && error.statusCode === 409) {
                return "already-claimed"
            }
            throw error
        }

        await NotificationManager.send({
            actor: user.id,
            recipient,
            context: user.id,
            title: `**${user.name}** used your referral`,
            message: `You gained ${referralRewardTokens} free tokens. Don't forget to thank them!`,
        })

        return "claimed"
    }                
}