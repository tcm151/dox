import type { User, Account, Profile, Topic } from "@@/shared/types"
import { Validator } from "@@/shared/utils/Validator"

export class UserManager {
    static async getProfile(user: User): Promise<Profile> {
        const moderatedTopics = await new DatabaseQuery()
            .addSql(`
                SELECT id, score
                FROM topic
                WHERE moderators CONTAINS $user
                ORDER BY score DESC
            `)
            .addRecord("user", user.id)
            .queryAll<Pick<Topic, "id" | "score">>()

        return { ...user, topics: { following: user.topics, moderates: moderatedTopics.map(topic => topic.id) } }
    }

    static async create(email: string, name: string, password: string, registrationId?: string): Promise<{ user: User, account: Account }> {
        
        new Validator("User")
            .match(email, "user.email")
            .match(name, "user.name")
            .match(password, "user.password")
            .confirm()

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
                        RETURN AFTER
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