BEGIN TRANSACTION;

-- Add the configurable Hot recency window.
DEFINE FIELD IF NOT EXISTS feeds.hot ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS feeds.hot.recency ON appSettings
    TYPE int DEFAULT ALWAYS 24 ASSERT $value >= 1 AND $value <= 720;

-- Populate settings records created before the field existed.
UPDATE appSettings SET feeds.hot.recency = 24
WHERE feeds.hot.recency = NONE;

-- Record the schema version with the settings upgrade.
UPSERT migration SET version = '2026.6.7', time = time::now()
WHERE version = '2026.6.7';
COMMIT;
