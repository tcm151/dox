BEGIN TRANSACTION;

-- Keep report-history audit logging safe for reports that predate the history field.
DEFINE EVENT OVERWRITE moderatorLogReportUpdate ON report
    WHEN $event = 'UPDATE' AND ($after.history ?? []).len() > ($before.history ?? []).len()
    THEN {
        LET $entry = array::last($after.history);
        CREATE moderatorLog SET
            actor = $entry.user,
            action = $entry.action,
            target = $after.id,
            details = {
                before: { status: $entry.changes.status.before },
                after: { status: $entry.changes.status.after, message: $entry.message },
                topic: $entry.changes.topic,
                changes: $entry.changes
            };
    };
UPDATE report SET history = [] WHERE history = NONE;

UPSERT migration SET version = '2026.7.1', time = time::now()
WHERE version = '2026.7.1';
COMMIT;
