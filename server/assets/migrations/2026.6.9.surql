BEGIN TRANSACTION;

-- Make report-history updates safe before migration 2026.7.0 rewrites report subjects.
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

-- Remove image references whose legacy image records no longer exist before they are remapped.
UPDATE post SET images = (images ?? []).filter(|$image| record::exists($image))
WHERE !(images ?? []).all(|$image| record::exists($image));
UPDATE thread SET images = (images ?? []).filter(|$image| record::exists($image))
WHERE !(images ?? []).all(|$image| record::exists($image));
UPDATE draft SET images = (images ?? []).filter(|$image| record::exists($image))
WHERE !(images ?? []).all(|$image| record::exists($image));
UPDATE gallery SET images = (images ?? []).filter(|$image| record::exists($image))
WHERE !(images ?? []).all(|$image| record::exists($image));

UPSERT migration SET version = '2026.6.9', time = time::now()
WHERE version = '2026.6.9';
COMMIT;
