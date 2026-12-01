BEGIN TRANSACTION;

-- Add account-scoped home-feed, feed-sort, and comment-sort preferences.
DEFINE FIELD IF NOT EXISTS feed ON userSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS feed.type ON userSettings
    TYPE string DEFAULT ALWAYS "popular" ASSERT $value IN ["popular", "following", "mutuals"];
DEFINE FIELD IF NOT EXISTS feed.sort ON userSettings
    TYPE string DEFAULT ALWAYS "hot" ASSERT $value IN ["new", "hot", "top"];
DEFINE FIELD IF NOT EXISTS comments ON userSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS comments.sort ON userSettings
    TYPE string DEFAULT ALWAYS "hot" ASSERT $value IN ["new", "hot", "top"];

-- Backfill settings created before the preference fields existed.
UPDATE userSettings SET
    feed.type = feed.type ?? "popular",
    feed.sort = feed.sort ?? "hot",
    comments.sort = comments.sort ?? "hot";

-- Record the schema version with the preferences upgrade.
UPSERT migration SET version = '2026.6.8', time = time::now()
WHERE version = '2026.6.8';
COMMIT;
