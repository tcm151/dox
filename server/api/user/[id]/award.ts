import { awardTransferTokens } from "@@/shared/utils/tokenEconomy"
import { NotificationManager } from "@@/server/utils/repos/NotificationManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"
const maxTokens = 65536

export default defineEventHandler(async (event) => {
    const awarder = await authenticateRequest(event)
    const { id } = event.context.params!

    await UserSettingsManager.isBlocked(awarder, `user:${id}`)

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
            IF $target.tokens + $awardCost > $maxTokens {
                fn::http(409, "This user cannot receive more tokens.");
            };

            UPDATE $target SET
                votes.awards = array::union(votes.awards, [$awarder]),
                tokens += $awardCost;
            UPDATE $awarder SET
                tokens -= $awardCost;

        `)
        .addTransaction()
        .addRecord("target", `user:${id}`)
        .addRecord("awarder", awarder.id)
        .addParameter("awardCost", awardTransferTokens)
        .addParameter("maxTokens", maxTokens)
        .execute()

    await NotificationManager.send({
        actor: awarder.id,
        recipient: `user:${id}`,
        context: `user:${id}`,
        title: `**${awarder.name}** awarded you tokens`,
        message: `You gained ${awardTransferTokens} tokens. Don't forget to thank them!`,
    })

    return { awarded: true }
})