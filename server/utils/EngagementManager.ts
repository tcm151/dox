import type { User } from "@@/shared/types"
import { parseRecordId } from "@@/shared/utils/records"
import { awardCost, tokenBalanceLimit } from "@@/shared/utils/tokens"
import { NotificationManager } from "@@/server/utils/repos/NotificationManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

const awardableContentTypes = ["post", "thread", "gallery", "link", "recording", "comment"]
type AwardedContent = { id: string, user: string }

export class EngagementManager {
    static async award(targetId: string, awarder: User): Promise<{ awarded: true }> {
        const target = parseRecordId(targetId)
        if (!target) {
            throw createError({ statusCode: 400, statusMessage: "Award target must be a record ID." })
        }

        if (target.table === "user") {
            await this.awardUser(targetId, awarder)
        }
        else {
            if (!awardableContentTypes.includes(target.table)) {
                throw createError({ statusCode: 400, statusMessage: "This content type cannot be awarded." })
            }
            await this.awardContent(targetId, target.table, awarder)
        }

        return { awarded: true }
    }

    private static async awardUser(targetId: string, awarder: User): Promise<void> {
        await UserSettingsManager.isBlocked(awarder, targetId)

        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($target) {
                    fn::http(404, "User not found.");
                };
                IF $target = $awarder {
                    fn::http(400, "You cannot award yourself.");
                };
                IF $target = user:deleted {
                    fn::http(409, "Deleted users cannot receive awards.");
                };
                IF $target.votes.awards CONTAINS $awarder {
                    fn::http(409, "You have already awarded this user.");
                };
                IF $awarder.tokens < $awardCost {
                    fn::http(409, "You do not have enough tokens.");
                };
                IF $target.tokens + $awardCost > $tokenBalanceLimit {
                    fn::http(409, "This user cannot receive more tokens.");
                };

                UPDATE $target SET
                    votes.awards = array::union(votes.awards, [$awarder]),
                    tokens += $awardCost;
                UPDATE $awarder SET
                    tokens -= $awardCost;
            `)
            .addTransaction()
            .addRecord("target", targetId)
            .addRecord("awarder", awarder.id)
            .addParameter("awardCost", awardCost)
            .addParameter("tokenBalanceLimit", tokenBalanceLimit)
            .execute()

        await NotificationManager.send({
            actor: awarder.id,
            recipient: targetId,
            context: targetId,
            title: `**${awarder.name}** awarded you tokens`,
            message: `You gained ${awardCost} tokens. Don't forget to thank them!`,
        })
    }

    private static async awardContent(targetId: string, targetType: string, awarder: User): Promise<void> {
        await UserSettingsManager.isBlocked(awarder, targetId)

        const target = await new DatabaseQuery()
            .addSql(`
                IF $target.user = $awarder {
                    fn::http(400, "You cannot award your own content.");
                };
                IF $target.votes.awards CONTAINS $awarder {
                    fn::http(409, "You have already awarded this.");
                };
                IF $awarder.tokens < $awardCost {
                    fn::http(409, "You don't have enough tokens.");
                };
                IF $target.user.tokens + $awardCost > $tokenBalanceLimit {
                    fn::http(409, "This user cannot receive more tokens.");
                };

                UPDATE $target SET
                    votes.awards = array::union(votes.awards, [$awarder]);
                UPDATE $awarder SET
                    tokens -= $awardCost;
                UPDATE $target.user SET
                    tokens += $awardCost;

                RETURN SELECT id, user FROM $target;
            `)
            .addTransaction()
            .addRecord("target", targetId)
            .addRecord("awarder", awarder.id)
            .addParameter("awardCost", awardCost)
            .addParameter("tokenBalanceLimit", tokenBalanceLimit)
            .queryOne<AwardedContent>()

        await NotificationManager.send({
            actor: awarder.id,
            recipient: target.user,
            context: target.id,
            title: `**${awarder.name}** awarded your **${targetType}**`,
            message: `You gained ${awardCost} tokens. Don't forget to thank them!`,
        })
    }
}
