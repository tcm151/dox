BEGIN TRANSACTION;

-- Rename the derived discovery index and reserve feed for saved definitions.
DEFINE TABLE OVERWRITE discover AS
SELECT id, id AS sourceId, time,
    fn::calculate_score(votes.positive, votes.misleading, votes.negative, visits) AS score,
    user, topics
FROM post, thread, gallery, link
WHERE IF id IS NONE THEN false ELSE (
    (record::tb(id) = 'post' AND status = 'active')
    OR (record::tb(id) = 'thread' AND replyTo = NONE AND status = 'active')
    OR (record::tb(id) = 'gallery' AND status = 'active')
    OR (record::tb(id) = 'link' AND status = 'active')
) END;
DEFINE FIELD OVERWRITE hot ON discover
    COMPUTED fn::sort_hot(score, time, time::now());

LET $feedFields = (INFO FOR TABLE feed).fields;
IF $feedFields.hot != NONE {
    REMOVE TABLE feed;
};

-- add the new custom user feed table
DEFINE TABLE IF NOT EXISTS feed SCHEMAFULL;
DEFINE FIELD IF NOT EXISTS author ON feed
    TYPE record<user>;
DEFINE FIELD IF NOT EXISTS name ON feed
    TYPE string ASSERT $value.len() > 0;
DEFINE FIELD IF NOT EXISTS description ON feed
    TYPE string ASSERT $value.len() > 0 AND $value.len() <= 256;
DEFINE FIELD IF NOT EXISTS users ON feed
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD IF NOT EXISTS topics ON feed
    TYPE array<record<topic>> DEFAULT ALWAYS [];
DEFINE FIELD IF NOT EXISTS types ON feed
    TYPE array<string> DEFAULT ALWAYS []
    ASSERT $value.all(|$type| $type IN ["post", "link", "thread", "gallery"]);
DEFINE FIELD IF NOT EXISTS mode ON feed
    TYPE string DEFAULT ALWAYS "any" ASSERT $value IN ["any", "all"];
DEFINE FIELD IF NOT EXISTS sort ON feed
    TYPE string DEFAULT ALWAYS "hot" ASSERT $value IN ["new", "hot", "top"];
DEFINE FIELD IF NOT EXISTS time ON feed
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD IF NOT EXISTS updated ON feed
    TYPE option<datetime>;
DEFINE INDEX IF NOT EXISTS feedName ON TABLE feed
    FIELDS author, name UNIQUE;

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
