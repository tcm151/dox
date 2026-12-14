BEGIN TRANSACTION;

-- Record the 2026.8.1 migration version.
UPSERT migration SET version = '2026.8.1', time = time::now()
WHERE version = '2026.8.1';
COMMIT;
