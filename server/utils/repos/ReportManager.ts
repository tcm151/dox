import type { Report } from "@@/shared/types"
import { NotificationManager } from "@@/server/utils/repos/NotificationManager"

interface ReportMessageOptions {
    reportId: string
    actorId: string
    topicId?: string
    message: unknown
}

interface ReportTopicMessageOptions extends ReportMessageOptions {
    topicId: string
}

interface ReportResult {
    report: Report
    subjectOwnerId: string
}

interface ReportRestoreResult extends ReportResult {
    subjectWasQuarantined: boolean
}

interface ReportRemovalResult extends ReportResult {
    complaints: Array<{ user: string }>
    newlyQuarantined: boolean
}

interface OwnerAppealStatus {
    id: string
    subject: Report["subject"]["id"]
    status: Report["status"]
    moderator?: Report["moderator"]
    history: Report["history"]
}

export class ReportManager {
    static async listGlobal(): Promise<Report[]> {
        return await new DatabaseQuery()
            .addSql(`
                SELECT id, subject.{id, content, context}, owner, topics, time, status,
                    complaints.{user.{id, name, roles}, reason, time},
                    moderator.{id, name, roles},
                    history.{action, message, user.{id, name, roles}, time, changes}
                FROM report
                WHERE record::exists(subject)
                ORDER BY time DESC
            `)
            .queryAll<Report>()
    }

    static async listForModerator(userId: string): Promise<Report[]> {
        return await new DatabaseQuery()
            .addSql(`
                LET $topics = (
                    SELECT VALUE id
                    FROM topic
                    WHERE moderators CONTAINS $user
                );
                RETURN SELECT id, topics, time, status, owner,
                    moderator.{id, name, roles},
                    subject.{id, content, context},
                    complaints.{user.{id, name, roles}, reason, time},
                    history.{action, message, user.{id, name, roles}, time, changes}
                FROM report
                WHERE record::exists(subject)
                AND (subject != $user AND subject.user != $user)
                AND (
                    (topics CONTAINSANY $topics AND (status != "appealed" OR moderator != $user))
                    OR $user.roles CONTAINS "admin"
                )
                ORDER BY time DESC
            `)
            .addTransaction()
            .addRecord("user", userId)
            .queryValue<Report[]>()
    }

    static async listForTopic(topicId: string, userId: string): Promise<Report[]> {
        return await new DatabaseQuery()
            .addSql(`
                IF NOT ($topic.moderators CONTAINS $user OR $user.roles CONTAINS "admin") {
                    fn::http(403, "You cannot moderate this topic.");
                };

                SELECT id, subject.{id, content, context}, owner, topics, time, status,
                    complaints.{user.{id, name, roles}, reason, time},
                    moderator.{id, name, roles},
                    history.{action, message, user.{id, name, roles}, time, changes},
                    status IN ["pending", "appealed"] AND array::len(array::union(complaints.*.user, [])) >= $topic.moderation.priorityReportThreshold AS priority
                FROM report
                WHERE record::exists(subject)
                AND topics CONTAINS $topic
                AND (
                    $user.roles CONTAINS "admin"
                    OR (
                        subject != $user
                        AND subject.user != $user
                        AND (status != "appealed" OR moderator != $user)
                    )
                )
                ORDER BY time DESC
            `)
            .addTransaction()
            .addRecord("topic", topicId)
            .addRecord("user", userId)
            .queryAll<Report>()
    }

    static async clean(): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                DELETE report
                WHERE !record::exists(subject);
            `)
            .execute()
    }

    static async create(subjectId: string, reporterId: string, reason: unknown): Promise<void> {
        const normalizedReason = typeof reason === "string" ? reason.trim() : ""
        if (!normalizedReason) {
            throw createError({ status: 400, statusText: "A report reason is required." })
        }

        await new DatabaseQuery()
            .addSql(`
                LET $existing = (
                    SELECT VALUE id
                    FROM ONLY report
                    WHERE subject = $subject
                    LIMIT 1
                );
                IF $existing = NONE {
                    CREATE report SET
                        subject = $subject,
                        complaints = [{ user: $reporter, reason: $reason, time: time::now() }];
                } ELSE {
                    UPDATE $existing SET
                        complaints += { user: $reporter, reason: $reason, time: time::now() };
                };
            `)
            .addTransaction()
            .addRecord("subject", subjectId)
            .addRecord("reporter", reporterId)
            .addParameter("reason", normalizedReason)
            .execute()
    }

    static async resolve(options: ReportMessageOptions): Promise<Report[]> {
        const { reportId, actorId, topicId, message } = options
        const normalizedMessage = typeof message === "string" ? message.trim() : ""
        if (!normalizedMessage) {
            throw createError({ status: 400, statusText: "A report decision message is required." })
        }

        const result = await new DatabaseQuery()
            .addSql(`
                IF $report.subject = $user OR $report.subject.user = $user {
                    fn::http(403, "You cannot moderate reports about your own content.");
                };
                IF $topic != NONE {
                    IF NOT ($topic.moderators CONTAINS $user) {
                        fn::http(403, "You cannot moderate this topic.");
                    };
                    IF NOT ($report.topics CONTAINS $topic) {
                        fn::http(404, "This report is not part of this topic.");
                    };
                };
                IF $report.status = "appealed" {
                    fn::http(409, "Pending appeals must be handled through appeal review.");
                };

                LET $beforeStatus = $report.status;
                LET $subjectWasQuarantined = $report.subject.status = "quarantined";
                IF $subjectWasQuarantined {
                    UPDATE $report.subject SET status = "active";
                };

                UPDATE $report SET
                    status = "closed",
                    moderator = $user,
                    history += {
                        action: "report.approved",
                        message: $message,
                        user: $user,
                        time: time::now(),
                        changes: { status: { before: $beforeStatus, after: "closed" } }
                    };

                LET $updated = (SELECT * FROM ONLY $report);
                RETURN {
                    report: $updated,
                    subjectOwnerId: $report.subject.user,
                    subjectWasQuarantined: $subjectWasQuarantined
                };
            `)
            .addTransaction()
            .addRecord("report", `report:${reportId}`)
            .addRecord("user", actorId)
            .addRecord("topic", topicId)
            .addParameter("message", normalizedMessage)
            .queryValue<ReportRestoreResult>()

        if (result.subjectWasQuarantined) {
            await NotificationManager.send({
                actor: actorId,
                recipient: result.subjectOwnerId,
                context: result.report.subject,
                title: "Your content was **restored**",
                message: "The moderation decision changed, and your content has been restored.",
            })
        }

        return [result.report]
    }

    static async reopen(options: ReportMessageOptions): Promise<Report[]> {
        const { reportId, actorId, topicId, message } = options
        const normalizedMessage = typeof message === "string" ? message.trim() : ""
        if (!normalizedMessage) {
            throw createError({ status: 400, statusText: "A report reopen message is required." })
        }

        const result = await new DatabaseQuery()
            .addSql(`
                IF $report.subject = $user OR $report.subject.user = $user {
                    fn::http(403, "You cannot moderate reports about your own content.");
                };
                IF $topic != NONE {
                    IF NOT ($topic.moderators CONTAINS $user) {
                        fn::http(403, "You cannot moderate this topic.");
                    };
                    IF NOT ($report.topics CONTAINS $topic) {
                        fn::http(404, "This report is not part of this topic.");
                    };
                };
                IF $report.status = "appealed" {
                    fn::http(409, "Pending appeals cannot be reopened.");
                };

                LET $beforeStatus = $report.status;
                LET $subjectWasQuarantined = $report.subject.status = "quarantined";
                IF $subjectWasQuarantined {
                    UPDATE $report.subject SET status = "active";
                };

                UPDATE $report SET
                    status = "pending",
                    moderator = NONE,
                    history += {
                        action: "report.reopened",
                        message: $message,
                        user: $user,
                        time: time::now(),
                        changes: { status: { before: $beforeStatus, after: "pending" } }
                    };

                LET $updated = (SELECT * FROM ONLY $report);
                RETURN {
                    report: $updated,
                    subjectOwnerId: $report.subject.user,
                    subjectWasQuarantined: $subjectWasQuarantined
                };
            `)
            .addTransaction()
            .addRecord("report", `report:${reportId}`)
            .addRecord("user", actorId)
            .addRecord("topic", topicId)
            .addParameter("message", normalizedMessage)
            .queryValue<ReportRestoreResult>()

        if (result.subjectWasQuarantined) {
            await NotificationManager.send({
                actor: actorId,
                recipient: result.subjectOwnerId,
                context: result.report.subject,
                title: "Your content was **restored**",
                message: "The report was reopened, and the previous removal no longer applies.",
            })
        }

        return [result.report]
    }

    static async remove(options: ReportMessageOptions): Promise<Report[]> {
        const { reportId, actorId, topicId, message } = options
        const normalizedMessage = typeof message === "string" ? message.trim() : ""
        if (!normalizedMessage) {
            throw createError({ status: 400, statusText: "A report removal message is required." })
        }

        const result = await new DatabaseQuery()
            .addSql(`
                IF $report.subject = $user OR $report.subject.user = $user {
                    fn::http(403, "You cannot moderate reports about your own content.");
                };
                IF $topic != NONE {
                    IF NOT ($topic.moderators CONTAINS $user) {
                        fn::http(403, "You cannot moderate this topic.");
                    };
                    IF NOT ($report.topics CONTAINS $topic) {
                        fn::http(404, "This report is not part of this topic.");
                    };
                };

                IF $report.status = "appealed" {
                    fn::http(409, "Pending appeals must be handled through appeal review.");
                };

                LET $beforeStatus = $report.status;
                LET $newlyQuarantined = $report.subject.status != "quarantined";
                IF $newlyQuarantined {
                    IF NOT ($report.subject.status IN ["active", "archived"]) {
                        fn::http(409, "This content cannot be quarantined from its current status.");
                    };
                    UPDATE $report.subject SET status = "quarantined";
                };

                UPDATE $report SET
                    status = "removed",
                    moderator = $user,
                    history += {
                        action: "report.removed",
                        message: $message,
                        user: $user,
                        time: time::now(),
                        changes: { status: { before: $beforeStatus, after: "removed" } }
                    };

                LET $updated = (SELECT * FROM ONLY $report);
                RETURN {
                    report: $updated,
                    subjectOwnerId: $report.subject.user,
                    complaints: $report.complaints,
                    newlyQuarantined: $newlyQuarantined
                };
            `)
            .addTransaction()
            .addRecord("report", `report:${reportId}`)
            .addRecord("user", actorId)
            .addRecord("topic", topicId)
            .addParameter("message", normalizedMessage)
            .queryValue<ReportRemovalResult>()

        if (result.newlyQuarantined) {
            const recipients = new Set([result.subjectOwnerId, ...result.complaints.map(complaint => complaint.user)])
            await Promise.all([...recipients].map(recipient => NotificationManager.send({
                actor: actorId,
                recipient,
                context: recipient === result.subjectOwnerId ? result.report.id : result.report.subject,
                title: recipient === result.subjectOwnerId
                    ? "Your content was **quarantined**"
                    : "A **report** you submitted was removed.",
                message: recipient === result.subjectOwnerId
                    ? "Moderators quarantined your content after reviewing a report."
                    : "Moderators removed content you reported.",
            })))
        }

        return [result.report]
    }

    static async removeTopic(options: ReportTopicMessageOptions): Promise<Report[]> {
        const { reportId, actorId, topicId, message } = options
        const normalizedMessage = typeof message === "string" ? message.trim() : ""
        if (!normalizedMessage) {
            throw httpError(400, "A topic removal message is required.")
        }

        const result = await new DatabaseQuery()
            .addSql(`
                IF $report.subject = $user OR $report.subject.user = $user {
                    fn::http(403, "You cannot moderate reports about your own content.");
                };
                IF NOT ($topic.moderators CONTAINS $user) {
                    fn::http(403, "You cannot moderate this topic.");
                };
                IF NOT ($report.topics CONTAINS $topic) {
                    fn::http(404, "This report is not part of this topic.");
                };
                IF $report.subject.context != NONE {
                    fn::http(409, "Comment report topics are inherited from the containing submission.");
                };
                IF $report.status != "pending" {
                    fn::http(409, "Only pending reports can remove a topic from a submission.");
                };

                LET $subject = $report.subject;
                UPDATE $subject SET
                    topics -= $topic;

                IF $topic.posts.len() = 0 AND $topic.threads.len() = 0 AND $topic.galleries.len() = 0 {
                    DELETE $topic;
                };

                UPDATE $report SET
                    history += {
                        action: "report.topic.removed",
                        message: $message,
                        user: $user,
                        time: time::now(),
                        changes: { topic: $topic }
                    };

                RETURN { report: (SELECT * FROM ONLY $report) };
            `)
            .addTransaction()
            .addRecord("report", `report:${reportId}`)
            .addRecord("user", actorId)
            .addRecord("topic", `topic:${topicId}`)
            .addParameter("message", normalizedMessage)
            .queryValue<{ report: Report }>()

        return [result.report]
    }

    static async getOwnerAppeal(reportId: string, ownerId: string): Promise<OwnerAppealStatus | null> {
        const result = await new DatabaseQuery()
            .addSql(`
                LET $appeal = (
                    SELECT id, subject, status,
                        moderator.{id, name, roles},
                        history.{action, message, user.{id, name, roles}, time, changes}
                    FROM ONLY report
                    WHERE id = $report
                    AND subject.user = $owner
                    LIMIT 1
                );
                RETURN { appeal: $appeal ?? null };
            `)
            .addTransaction()
            .addRecord("report", `report:${reportId}`)
            .addRecord("owner", ownerId)
            .queryValue<{ appeal?: OwnerAppealStatus | null }>()

        return result.appeal ?? null
    }

    static async submitAppeal(options: { reportId: string, ownerId: string, reason: unknown }): Promise<Report[]> {
        const { reportId, ownerId, reason } = options
        const normalizedReason = typeof reason === "string" ? reason.trim() : ""
        if (!normalizedReason) {
            throw createError({ status: 400, statusText: "An appeal reason is required." })
        }

        const result = await new DatabaseQuery()
            .addSql(`
                IF $report.subject != $owner AND $report.subject.user != $owner {
                    fn::http(403, "Only the owner of the moderated content can appeal.");
                };
                IF $report.status != "removed" OR $report.subject.status != "quarantined" {
                    fn::http(409, "Only removed content can be appealed.");
                };
                IF $report.moderator = NONE {
                    fn::http(409, "The original moderation decision is unavailable.");
                };
                IF array::any($report.history, |$entry| $entry.action = "report.appeal.submitted") {
                    fn::http(409, "This report already has an appeal.");
                };

                UPDATE $report SET
                    status = "appealed",
                    history += {
                        action: "report.appeal.submitted",
                        message: $reason,
                        user: $owner,
                        time: time::now(),
                        changes: { status: { before: "removed", after: "appealed" } }
                    };

                RETURN {
                    report: (SELECT * FROM ONLY $report),
                    subjectOwnerId: $report.subject.user
                };
            `)
            .addTransaction()
            .addRecord("report", `report:${reportId}`)
            .addRecord("owner", ownerId)
            .addParameter("reason", normalizedReason)
            .queryValue<ReportResult>()

        return [result.report]
    }

    static async acceptAppeal(options: ReportMessageOptions): Promise<Report[]> {
        const { reportId, actorId, topicId, message } = options
        const normalizedMessage = typeof message === "string" ? message.trim() : ""
        if (!normalizedMessage) {
            throw createError({ status: 400, statusText: "An appeal decision message is required." })
        }

        const result = await new DatabaseQuery()
            .addSql(`
                IF $report.subject = $user OR $report.subject.user = $user {
                    fn::http(403, "You cannot moderate reports about your own content.");
                };
                IF $topic != NONE {
                    IF NOT ($topic.moderators CONTAINS $user) {
                        fn::http(403, "You cannot moderate this topic.");
                    };
                    IF NOT ($report.topics CONTAINS $topic) {
                        fn::http(404, "This report is not part of this topic.");
                    };
                };
                IF $report.status != "appealed" OR $report.subject.status != "quarantined" {
                    fn::http(409, "The appealed content is no longer removed.");
                };
                IF $report.moderator = $user {
                    fn::http(403, "A different moderator must review the appeal.");
                };

                UPDATE $report.subject SET status = "active";
                UPDATE $report SET
                    status = "closed",
                    moderator = $user,
                    history += {
                        action: "report.appeal.accepted",
                        message: $message,
                        user: $user,
                        time: time::now(),
                        changes: {
                            status: { before: "appealed", after: "closed" },
                            subjectStatus: { before: "quarantined", after: "active" }
                        }
                    };

                RETURN {
                    report: (SELECT * FROM ONLY $report),
                    subjectOwnerId: $report.subject.user
                };
            `)
            .addTransaction()
            .addRecord("report", `report:${reportId}`)
            .addRecord("user", actorId)
            .addRecord("topic", topicId)
            .addParameter("message", normalizedMessage)
            .queryValue<ReportResult>()

        await NotificationManager.send({
            actor: actorId,
            recipient: result.subjectOwnerId,
            context: result.report.id,
            title: "Your **appeal** was **accepted**",
            message: "Moderators have restored your content.",
        })

        return [result.report]
    }

    static async rejectAppeal(options: ReportMessageOptions): Promise<Report[]> {
        const { reportId, actorId, topicId, message } = options
        const normalizedMessage = typeof message === "string" ? message.trim() : ""
        if (!normalizedMessage) {
            throw createError({ status: 400, statusText: "An appeal decision message is required." })
        }

        const result = await new DatabaseQuery()
            .addSql(`
                IF $report.subject = $user OR $report.subject.user = $user {
                    fn::http(403, "You cannot moderate reports about your own content.");
                };
                IF $topic != NONE {
                    IF NOT ($topic.moderators CONTAINS $user) {
                        fn::http(403, "You cannot moderate this topic.");
                    };
                    IF NOT ($report.topics CONTAINS $topic) {
                        fn::http(404, "This report is not part of this topic.");
                    };
                };
                IF $report.status != "appealed" OR $report.subject.status != "quarantined" {
                    fn::http(409, "The appealed content is no longer removed.");
                };
                IF $report.moderator = $user {
                    fn::http(403, "A different moderator must review the appeal.");
                };

                UPDATE $report SET
                    status = "denied",
                    moderator = $user,
                    history += {
                        action: "report.appeal.rejected",
                        message: $message,
                        user: $user,
                        time: time::now(),
                        changes: { status: { before: "appealed", after: "denied" } }
                    };

                RETURN {
                    report: (SELECT * FROM ONLY $report),
                    subjectOwnerId: $report.subject.user
                };
            `)
            .addTransaction()
            .addRecord("report", `report:${reportId}`)
            .addRecord("user", actorId)
            .addRecord("topic", topicId)
            .addParameter("message", normalizedMessage)
            .queryValue<ReportResult>()

        await NotificationManager.send({
            actor: actorId,
            recipient: result.subjectOwnerId,
            context: result.report.subject,
            title: "Your **appeal** was **rejected**",
            message: "The content remains removed.",
        })

        return [result.report]
    }
}