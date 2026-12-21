import type { Feedback } from "@@/shared/types"
import { SettingsManager } from "@@/server/utils/repos/SettingsManager"

export class FeedbackManager {
    static async list(): Promise<Feedback[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, content, time, user.{id, name, roles}, dismissed
                FROM feedback
                ORDER BY time DESC
            `)
            .queryAll<Feedback>()
    }

    // TODO this should be a helper in SettingsManager
    static async requireSubmissionEnabled(): Promise<boolean> {
        const settings = await SettingsManager.get()
        if (!settings.misc.feedback.enabled) {
            throw httpError(403, "Feedback is disabled.")
        }

        return settings.misc.feedback.allowAnonymous
    }

    // TODO ternary is not necessary, undefined userId would assign NONE to user anyways
    static async submit(userId: string | undefined, content: string): Promise<Feedback> {
        const query = new DatabaseQuery()
            .addSql(userId
                ? `CREATE feedback SET user = $user, content = $content`
                : `CREATE feedback SET content = $content`,
            )
            .addParameter("content", content)

        if (userId) {
            query.addRecord("user", userId)
        }

        return await query.queryOne<Feedback>()
    }

    static async dismiss(feedbackId: Feedback["id"]): Promise<Feedback> {
        return await new DatabaseQuery()
            .addSql(`
                UPDATE $feedback SET
                    dismissed = true
            `)
            .addRecord("feedback", feedbackId)
            .queryOne<Feedback>()
    }
}
