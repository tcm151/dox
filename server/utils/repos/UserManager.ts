import type { User, Account, Profile, Topic, Role } from "@@/shared/types"
import type { UpdateProfileRequest, UserProfileView } from "@@/shared/types/requests"
import { tokenBalanceLimit } from "@@/shared/utils/tokens"
import { SubscriptionManager } from "@@/server/utils/payments/SubscriptionManager"
import { UserSettingsManager } from "@@/server/utils/repos/UserSettingsManager"

export class UserManager {
    static async isUsernameTaken(username: string, userId: User["id"]): Promise<boolean> {
        const user = await new DatabaseQuery()
            .addSql(`
                SELECT id
                FROM user
                WHERE name = $name
                AND id != $user
            `)
            .addParameter("name", username)
            .addRecord("user", userId)
            .queryOptional<Pick<User, "id">>()

        return user !== undefined
    }

    static async getPublicProfile(userId: User["id"], viewer?: User): Promise<UserProfileView> {
        const visible = await UserSettingsManager.canViewProfile(userId, viewer)

        const profile = await new DatabaseQuery()
            .addSql(`
                SELECT id, name, photo,
                    IF $visible THEN link ELSE NONE END AS link,
                    IF $visible THEN description ELSE NONE END AS description,
                    dateJoined,
                    IF $visible THEN topics ELSE [] END AS topics,
                    IF $visible THEN followers ELSE [] END AS followers,
                    IF $visible THEN following ELSE [] END AS following,
                    visits, votes, score,
                    $visible AS visible
                FROM $user
            `)
            .addRecord("user", userId)
            .addParameter("visible", visible)
            .queryOne<UserProfileView>()

        if (!profile.visible) return profile

        const hasActiveMembership = await new SubscriptionManager()
            .hasActiveMembership(profile.id, new Date())
        if (!hasActiveMembership) return profile

        return {
            ...profile,
            membership: { status: "active" },
        }
    }

    static async addRole(userId: User["id"], role: Role): Promise<User["roles"]> {
        if (role === "author") {
            throw httpError(403, "The author role is managed through publication contributors.")
        }

        const user = await new DatabaseQuery()
            .addSql(`
                UPDATE $user SET
                    roles = array::union(roles, [$role]);
            `)
            .addRecord("user", userId)
            .addParameter("role", role)
            .queryOne<User>()

        return user.roles
    }

    static async removeRole(userId: User["id"], role: Role): Promise<User["roles"]> {
        if (role === "author") {
            throw httpError(403, "The author role is managed through publication contributors.")
        }

        const user = await new DatabaseQuery()
            .addSql(`
                UPDATE $user SET
                    roles = array::difference(roles, [$role]);
            `)
            .addRecord("user", userId)
            .addParameter("role", role)
            .queryOne<User>()

        return user.roles
    }

    static async getProfile(user: User): Promise<Profile> {
        const [moderatedTopics, membershipTier, alerts] = await Promise.all([
            new DatabaseQuery()
                .addSql(`
                    SELECT id, score
                    FROM topic
                    WHERE moderators CONTAINS $user
                    ORDER BY score DESC
                `)
                .addRecord("user", user.id)
                .queryAll<Pick<Topic, "id" | "score">>(),
            new SubscriptionManager().getActiveMembershipTier(user.id),
            AlertManager.getUserAlerts(user.id)
        ])

        const profile: Profile = {
            ...user,
            alerts: alerts.map(alert => alert.target.id),
            topics: { following: user.topics, moderates: moderatedTopics.map(topic => topic.id) },
        }
        if (membershipTier !== undefined) {
            profile.membership = { name: membershipTier.name, status: "active", tier: membershipTier.level }
        }
        return profile
    }

    static async updatePhoto(userId: User["id"], photo: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($user) {
                    fn::http(404, "User not found.");
                };
                IF !record::exists($photo) OR $photo.category != "image" OR $photo.status != "active" {
                    fn::http(404, "Image not found.");
                };
                IF $photo.user != $user {
                    fn::http(403, "You can only use an image you uploaded.");
                };
                IF $photo.linked != $user {
                    fn::http(403, "This image was not uploaded for your profile.");
                };
                LET $oldPhoto = $user.photo;
                UPDATE $user SET
                    photo = $photo;

                IF $oldPhoto != NONE AND $oldPhoto != $photo {
                    LET $deleted = (DELETE ONLY $oldPhoto RETURN BEFORE);
                    IF $deleted != NONE {
                        IF $deleted.user.tokens + $deleted.tokens > $tokenBalanceLimit {
                            fn::http(409, "The previous photo's refund would exceed its owner's token balance limit.");
                        };
                        UPDATE $deleted.user
                            SET tokens += $deleted.tokens;

                        CREATE type::record("mediaTrash", $deleted.id) SET
                            type = "image",
                            extension = $deleted.type;
                    };
                };
            `)
            .addTransaction()
            .addRecord("user", userId)
            .addRecord("photo", photo)
            .addParameter("tokenBalanceLimit", tokenBalanceLimit)
            .execute()
    }

    static async clearPhoto(userId: User["id"]): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                IF !record::exists($user) {
                    fn::http(404, "User not found.");
                };
                UPDATE $user UNSET photo;
            `)
            .addTransaction()
            .addRecord("user", userId)
            .execute()
    }

    static async updateProfile(userId: User["id"], profile: UpdateProfileRequest): Promise<unknown[][]> {
        return await new DatabaseQuery()
            .addSql(`
                UPDATE $user SET
                    link = $link,
                    description = $description;

                IF $name != $user.name {
                    IF !appSettings:default.admin.accounts.usernameChanges {
                        fn::http(403, "Username changes are disabled on this site.");
                    };
                    LET $changeCooldown = appSettings:default.admin.accounts.changeCooldown;
                    IF $changeCooldown > 0s {
                        LET $lastChanged = (
                            SELECT VALUE time
                            FROM ONLY moderatorLog
                            WHERE target = $user
                            AND action = "username.change"
                            ORDER BY time DESC
                            LIMIT 1
                        );
                        LET $now = time::now();
                        IF $lastChanged != NONE AND $now < $lastChanged + $changeCooldown {
                            LET $remaining = $lastChanged + $changeCooldown - $now;
                            fn::http(409, string::concat("You must wait ", <string>$remaining, " before changing your username."));
                        };
                    };

                    CREATE moderatorLog SET
                        actor = $user,
                        action = "username.change",
                        target = $user,
                        details = { name: { before: $user.name, after: $name } };

                    UPDATE $user SET
                        name = $name;
                }
            `)
            .addTransaction()
            .addRecord("user", userId)
            .addParameter("name", profile.name)
            .addParameter("link", profile.link)
            .addParameter("description", profile.description)
            .execute<unknown>()
    }

    static async create(email: string, name: string, password: string, registrationId?: string): Promise<{ user: User, account: Account }> {
        return await new DatabaseQuery()
            .addSql(`
                IF $registration != NONE {
                    IF !record::exists($registration) {
                        fn::http(400, "The invitation is invalid, expired, revoked, already used, or assigned to another email.");
                    };
                    IF $registration.status != "invited" OR string::lowercase($registration.email) != string::lowercase($email) OR $registration.expired {
                        fn::http(400, "The invitation is invalid, expired, revoked, already used, or assigned to another email.");
                    };
                };

                LET $user = (
                    CREATE ONLY user SET
                        name = $name
                );

                CREATE ONLY userSettings SET
                    user = $user.id;
    
                let $account = (
                    CREATE ONLY account SET
                        user = $user.id,
                        email = $email,
                        password = crypto::argon2::generate($password)
                );

                IF $registration != NONE {
                    LET $redeemed = (
                        UPDATE ONLY $registration SET
                            status = "redeemed",
                            redeemedAt = time::now()
                        WHERE status = "invited"
                        AND expired = false
                    );
                    IF $redeemed = NONE {
                        fn::http(409, "The invitation is no longer available.");
                    };
                    CREATE moderatorLog SET
                        actor = $user.id,
                        action = "registration.redeemed",
                        target = $registration,
                        details = { status: { before: "invited", after: "redeemed" } };
                };

                RETURN {
                    user: $user,
                    account: $account
                };
            `)
            .addTransaction()
            .addParameter("email", email)
            .addParameter("name", name)
            .addParameter("password", password)
            .addRecord("registration", registrationId)
            .queryValue<{ user: User, account: Account }>()
    }
}