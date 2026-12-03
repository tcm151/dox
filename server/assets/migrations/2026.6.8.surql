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

-- Remove only the legacy feed view so development replay preserves saved definitions.
LET $feedDefinition = (INFO FOR DB).tables.feed;
IF $feedDefinition CONTAINS " AS SELECT " {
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

-- Add private-by-default visibility to saved feeds.
DEFINE FIELD IF NOT EXISTS visibility ON feed
    TYPE string DEFAULT ALWAYS "private" ASSERT $value IN ["private", "public"];
UPDATE feed SET visibility = "private" WHERE visibility = NONE;

-- Track followed feeds on users and derive each feed's follower list.
DEFINE FIELD OVERWRITE feeds ON user
    TYPE array<record<feed>> DEFAULT ALWAYS []
    REFERENCE ON DELETE UNSET;
UPDATE user SET feeds = feeds ?? [];
DEFINE FIELD OVERWRITE followers ON feed
    COMPUTED <~(user FIELD feeds);

-- Enable saved feeds by default for existing installations.
DEFINE FIELD IF NOT EXISTS feeds.saved ON appSettings
    TYPE bool DEFAULT ALWAYS true;
UPDATE appSettings SET feeds.saved = true WHERE feeds.saved = NONE;

-- Add configurable semantic and neutral appearance colors with the current palette defaults.
DEFINE FIELD IF NOT EXISTS appearance ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS appearance.mode ON appSettings
    TYPE string DEFAULT ALWAYS "light" ASSERT $value IN ["light", "dark"];
DEFINE FIELD IF NOT EXISTS appearance.allowModeSwitch ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD IF NOT EXISTS appearance.colors ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS appearance.colors.primary ON appSettings
    TYPE string DEFAULT ALWAYS "#2D2E42" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.secondary ON appSettings
    TYPE string DEFAULT ALWAYS "#6A6C77" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.link ON appSettings
    TYPE string DEFAULT ALWAYS "#78C3FB" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.info ON appSettings
    TYPE string DEFAULT ALWAYS "#8783D1" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.success ON appSettings
    TYPE string DEFAULT ALWAYS "#1FAD83" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.warning ON appSettings
    TYPE string DEFAULT ALWAYS "#FFBF1A" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.danger ON appSettings
    TYPE string DEFAULT ALWAYS "#F55D3E" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.light ON appSettings
    TYPE string DEFAULT ALWAYS "#FAFAFA" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.dark ON appSettings
    TYPE string DEFAULT ALWAYS "#2D2E42" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;

-- Populate settings records created before these fields existed.
UPDATE appSettings SET
    appearance.colors.primary = "#2D2E42",
    appearance.colors.secondary = "#6A6C77",
    appearance.colors.link = "#78C3FB",
    appearance.colors.info = "#8783D1",
    appearance.colors.success = "#1FAD83",
    appearance.colors.warning = "#FFBF1A",
    appearance.colors.danger = "#F55D3E",
    appearance.colors.light = "#FAFAFA",
    appearance.colors.dark = "#2D2E42"
WHERE appearance.colors = NONE;

-- Backfill neutral bases while preserving any existing semantic color settings.
UPDATE appSettings SET
    appearance.colors.light = appearance.colors.light ?? "#FAFAFA",
    appearance.colors.dark = appearance.colors.dark ?? "#2D2E42"
WHERE appearance.colors.light = NONE OR appearance.colors.dark = NONE;

-- Backfill existing installs with the light default and user mode switching enabled.
UPDATE appSettings SET
    appearance.mode = appearance.mode ?? "light",
    appearance.allowModeSwitch = appearance.allowModeSwitch ?? true
WHERE appearance.mode = NONE OR appearance.allowModeSwitch = NONE;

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

-- Add account-scoped appearance mode preferences that inherit the admin default.
DEFINE FIELD IF NOT EXISTS ui.colorMode ON userSettings
    TYPE string DEFAULT ALWAYS "default" ASSERT $value IN ["default", "light", "dark"];
UPDATE userSettings SET ui.colorMode = "default"
WHERE ui.colorMode = NONE;

UPSERT migration SET version = '2026.6.8', time = time::now()
WHERE version = '2026.6.8';
COMMIT;
