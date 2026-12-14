BEGIN TRANSACTION;

-- Add independent private-site access, defaulting existing installations to public.
DEFINE FIELD IF NOT EXISTS admin.access ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS admin.access.private ON appSettings
    TYPE bool DEFAULT ALWAYS false;
UPDATE appSettings SET admin.access.private = false
WHERE admin.access.private = NONE;

-- Record the 2026.8.1 migration version.
UPSERT migration SET version = '2026.8.1', time = time::now()
WHERE version = '2026.8.1';
COMMIT;
