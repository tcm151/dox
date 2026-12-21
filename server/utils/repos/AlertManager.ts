import type { Alert } from "@@/shared/types"
import type { CreateAlertRequest } from "@@/shared/types/requests"

export class AlertManager {
    static async getUserTargets(user: string): Promise<string[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT VALUE target
                FROM alert
                WHERE user = $user;
            `)
            .addRecord("user", user)
            .queryValue<string[]>()
    }

    static async add(user: string, alert: CreateAlertRequest): Promise<Alert> {
        return await new DatabaseQuery()
            .addSql(`
                RETURN CREATE alert SET
                    user = $user,
                    target = $target;
            `)
            .addRecord("user", user)
            .addRecord("target", alert.target)
            .queryOne<Alert>()
    }

    static async remove(user: string, target: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                DELETE FROM alert
                WHERE user = $user
                AND target = $target;
            `)
            .addRecord("user", user)
            .addRecord("target", target)
            .execute()
    }
}
