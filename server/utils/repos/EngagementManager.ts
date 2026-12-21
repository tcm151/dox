import type { User, Voteable } from "@@/shared/types"
import { parseRecordId } from "@@/shared/utils/records"
import { awardCost, tokenBalanceLimit } from "@@/shared/utils/tokens"
import { NotificationManager } from "@@/server/utils/repos/NotificationManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

const awardableContentTypes = ["post", "thread", "gallery", "link", "recording", "comment"]
type AwardedContent = { id: string, user: string }

// TODO EngagementManager and ContentManager have overlapping logic, could be merged

export class EngagementManager {
    static async award(targetId: string, awarder: User): Promise<{ awarded: true }> {
        const target = parseRecordId(targetId)
        if (!target) {
            throw httpError(400, "Award target must be a record ID.")
        }

        if (target.table === "user") {
            await this.awardUser(targetId, awarder)
        }
        else {
            if (!awardableContentTypes.includes(target.table)) {
                throw httpError(400, "This content type cannot be awarded.")
            }
            await this.awardContent(targetId, target.table, awarder)
        }

        return { awarded: true }
    }

    static async followUser(targetId: User["id"], follower: User): Promise<boolean> {
        await UserSettingsManager.isBlocked(follower, targetId)

        return await new DatabaseQuery()
            .addSql(`
                IF $follower = user:deleted {
                    fn::http(409, "Deleted users cannot be followed.");
                };
                UPDATE $user SET
                    following = array::union(following, [$follower]);

                UPDATE $follower SET
                    followers = array::union(followers, [$user]),
                    votes.positive = array::union(votes.positive, [$user]);

                RETURN true;
            `)
            .addTransaction()
            .addRecord("user", follower.id)
            .addRecord("follower", targetId)
            .queryValue<boolean>()
    }

    static async unfollowUser(targetId: User["id"], followerId: User["id"]): Promise<boolean> {
        return await new DatabaseQuery()
            .addSql(`
                IF $user.following CONTAINS $follower {
                    UPDATE $user SET
                        following = array::difference(following, [$follower]);
                };

                IF $follower.followers CONTAINS $user {
                    UPDATE $follower SET
                        followers = array::difference(followers, [$user]);
                };

                LET $alert = (
                    SELECT VALUE id
                    FROM ONLY alert
                    WHERE user = $follower
                    AND target = $user
                );
                IF $alert != NONE {
                    DELETE $alert;
                }

                RETURN true;
            `)
            .addTransaction()
            .addRecord("user", followerId)
            .addRecord("follower", targetId)
            .queryValue<boolean>()
    }

    static async getUserFollowers(targetId: User["id"], viewer: User | undefined): Promise<User[]> {
        if (!await UserSettingsManager.canViewProfile(targetId, viewer)) return []

        return await new DatabaseQuery()
            .addSql(`
                SELECT id, name, roles, traits, dateJoined, votes, score
                FROM user
                WHERE $user.followers CONTAINS id
                ORDER BY score DESC
            `)
            .addRecord("user", targetId)
            .queryAll<User>()
    }

    static async getUserFollowing(targetId: User["id"], viewer: User | undefined): Promise<User[]> {
        if (!await UserSettingsManager.canViewProfile(targetId, viewer)) return []

        return await new DatabaseQuery()
            .addSql(`
                SELECT id, name, roles, traits, dateJoined, votes, score
                FROM user
                WHERE $user.following CONTAINS id
                ORDER BY score DESC
            `)
            .addRecord("user", targetId)
            .queryAll<User>()
    }

    static async saveUser(targetId: User["id"], subscriberId: User["id"]): Promise<{ saved: true }> {
        // TODO should validation be in the transaction, or outside of it... Be more consistent
        if (targetId === subscriberId) {
            throw httpError(400, "You cannot save yourself.")
        }
        if (targetId === "user:deleted") {
            throw httpError(409, "Deleted users cannot be saved.")
        }

        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($target) {
                    fn::http(404, "This queryOne returns nothing.");
                };
                UPDATE $target SET
                    votes.saves = array::union(votes.saves, [$subscriber]);
            `)
            .addTransaction()
            .addRecord("target", targetId)
            .addRecord("subscriber", subscriberId)
            .execute()

        return { saved: true }
    }

    // TODO all managers methods should start with the user doing the action, then target for parameters
    static async unsaveUser(targetId: User["id"], subscriberId: User["id"]): Promise<{ saved: false }> {
        if (targetId === subscriberId) {
            throw httpError(400, "You cannot unsave yourself.")
        }

        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($target) {
                    fn::http(404, "This queryOne returns nothing.");
                };
                IF $target.votes.saves CONTAINS $subscriber {
                    UPDATE $target SET
                        votes.saves = array::difference(votes.saves, [$subscriber]);
                };
            `)
            .addTransaction()
            .addRecord("target", targetId)
            .addRecord("subscriber", subscriberId)
            .execute()

        return { saved: false }
    }

    static async votePositive(targetId: string, userId: User["id"]): Promise<Voteable["votes"]> {
        const item = await new DatabaseQuery()
            .addSql(`
                UPDATE $item SET
                    votes.positive = array::union(votes.positive, [$user]),
                    votes.misleading -= $user,
                    votes.negative -= $user;
            `)
            .addRecord("item", targetId)
            .addRecord("user", userId)
            .queryOne<Voteable>()

        return item.votes
    }

    // TODO decide if votes should add a visit or not, then update methods accordingly
    static async voteNegative(targetId: string, userId: User["id"]): Promise<Voteable["votes"]> {
        const item = await new DatabaseQuery()
            .addSql(`
                UPDATE $item SET
                    votes.positive -= $user,
                    votes.misleading -= $user,
                    votes.negative = array::union(votes.negative, [$user]);
                    // visits += 1;
            `)
            .addRecord("item", targetId)
            .addRecord("user", userId)
            .queryOne<Voteable>()

        return item.votes
    }

    static async voteMisleading(targetId: string, userId: User["id"]): Promise<Voteable["votes"]> {
        const item = await new DatabaseQuery()
            .addSql(`
                UPDATE $item SET
                    votes.positive -= $user,
                    votes.misleading = array::union(votes.misleading, [$user]),
                    votes.negative -= $user;
                    // visits += 1;
            `)
            .addRecord("item", targetId)
            .addRecord("user", userId)
            .queryOne<Voteable>()

        return item.votes
    }

    static async resetVote(targetId: string, userId: User["id"]): Promise<Voteable["votes"]> {
        const item = await new DatabaseQuery()
            .addSql(`
                UPDATE $item SET
                    votes.positive -= $user,
                    votes.misleading -= $user,
                    votes.negative -= $user;
                    // visits += 1;
            `)
            .addRecord("item", targetId)
            .addRecord("user", userId)
            .queryOne<Voteable>()

        return item.votes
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
