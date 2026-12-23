export type AuthenticatedSession = Session & { expiresAt: string }

export class SessionManager {
    static async add(account: Pick<Account, "id">) {
        return await new DatabaseQuery()
            .addSql(`
                LET $duration = appSettings:default.admin.accounts.sessionDuration;
                LET $sesh = (
                    CREATE ONLY session SET
                        account = $account
                );
    
                DELETE session
                WHERE account = $account
                AND (invalidated = true OR time::now() - time > $duration);
    
                RETURN SELECT id, time, invalidated, time + $duration AS expiresAt,
                    account.{id, email, user.{id, name, photo, link, description, topics, followers, following, dateJoined, visits, tokens, roles, traits, score, votes}}
                FROM session
                WHERE id = $sesh.id;
            `)
            .addTransaction()
            .addRecord("account", account.id)
            .queryOne<AuthenticatedSession>()
    }

    static async authenticateLogin(id: string, password: string) {
        const account = await new DatabaseQuery()
            .addSql(`
                SELECT id, email,
                    user.{id, name, photo, link, description, topics, followers, following, dateJoined, visits, tokens, roles, traits, score, votes}
                FROM account
                WHERE (email = $id OR user.name = $id)
                AND crypto::argon2::compare(password, $password);
            `)
            .addParameter("id", id)
            .addParameter("password", password)
            .queryOne<Omit<Account, "password">>()

        return await this.add(account);
    }

    static async authenticateToken(id: string) {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, time, invalidated, time + appSettings:default.admin.accounts.sessionDuration AS expiresAt,
                    account.{id, email, user.{id, name, photo, link, description, topics, followers, following, dateJoined, visits, tokens, roles, traits, score, votes}}
                FROM session
                WHERE id = $id
                AND invalidated = false
                AND time::now() - time <= appSettings:default.admin.accounts.sessionDuration;
            `)
            .addRecord("id", id)
            .queryOne<AuthenticatedSession>()
    }

    static async invalidateToken(id: string) {
        await new DatabaseQuery()
            .addSql(`
                UPDATE session SET
                    invalidated = true
                WHERE id = $id;
            `)
            .addRecord("id", id)
            .execute()
    }

    static async invalidateAccount(account: Account) {
        await new DatabaseQuery()
            .addSql(`
                UPDATE session SET
                    invalidated = true
                WHERE account.id = $account;
            `)
            .addRecord("account", account.id)
            .execute()
    }

    static async invalidateSessions(account: Pick<Account, "id">, currentSessionId: string) {
        await new DatabaseQuery()
            .addSql(`
                UPDATE session SET
                    invalidated = true
                WHERE account.id = $account
                AND id != $currentSession;
            `)
            .addRecord("account", account.id)
            .addRecord("currentSession", currentSessionId)
            .execute()
    }
}