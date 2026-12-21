import type { Alert } from "@@/shared/types"
import type { CreateAlertRequest } from "@@/shared/types/requests"

export class AlertManager {
    static async getUserAlerts(user: string): Promise<string[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT VALUE target
                FROM alert
                WHERE user = $user;
            `)
            .addRecord("user", user)
            .queryValue<string[]>()
    }

    static async add(user: string, alert: CreateAlertRequest): Promise<Alert["id"]> {
        const createdAlert = await new DatabaseQuery()
            .addSql(`
                LET $existing = (
                    SELECT VALUE id
                    FROM ONLY alert
                    WHERE user = $user
                    AND target = $target
                    LIMIT 1
                );
                IF $existing != NONE {
                    fn::http(409, "You are already getting alerts for this target.");
                };

                CREATE alert SET
                    user = $user,
                    target = $target;
            `)
            .addTransaction()
            .addRecord("user", user)
            .addRecord("target", alert.target)
            .queryOne<Alert>()
        
        return createdAlert.id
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

    static async getRecipients(target: string): Promise<string[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT VALUE user
                FROM alert
                WHERE target = $target;
            `)
            .addRecord("target", target)
            .queryValue<string[]>()
    }
}
