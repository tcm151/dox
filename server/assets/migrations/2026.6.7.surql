BEGIN TRANSACTION;

-- Add the configurable Hot recency window.
DEFINE FIELD IF NOT EXISTS feeds.hot ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS feeds.hot.recency ON appSettings
    TYPE int DEFAULT ALWAYS 24 ASSERT $value >= 1 AND $value <= 720;

-- Populate settings records created before the field existed.
UPDATE appSettings SET feeds.hot.recency = 24
WHERE feeds.hot.recency = NONE;

-- Add registration modes, preserving public signup for existing installations.
DEFINE FIELD IF NOT EXISTS admin ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS admin.registration ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS admin.registration.mode ON appSettings
    TYPE string ASSERT $value IN ["public", "request", "invite"] DEFAULT ALWAYS "public";
DEFINE FIELD OVERWRITE admin.registration.inviteExpiry ON appSettings
    TYPE option<string> ASSERT $value = NONE OR $value = "" OR $value = /^(?:\d+(?:ns|us|ms|s|m|h|d|w|y))+$/;

-- Populate settings records created before the field existed.
UPDATE appSettings SET admin.registration.mode = "public"
WHERE admin.registration.mode = NONE;
UPDATE appSettings SET admin.registration.inviteExpiry = ""
WHERE admin.registration.inviteExpiry = NONE;

-- Store an empty expiry as the explicit no-expiration value.
DEFINE FIELD OVERWRITE admin.registration.inviteExpiry ON appSettings
    TYPE string ASSERT $value = "" OR $value = /^(?:\d+(?:ns|us|ms|s|m|h|d|w|y))+$/ DEFAULT ALWAYS "";

-- Store join requests and invitations in one lifecycle record with random IDs as invitation tokens.
DEFINE TABLE IF NOT EXISTS registration SCHEMAFULL;
DEFINE FIELD IF NOT EXISTS email ON registration
    TYPE string ASSERT string::is_email($value);
DEFINE FIELD IF NOT EXISTS message ON registration
    TYPE option<string> ASSERT $value = NONE OR $value.len() <= 2000;
DEFINE FIELD IF NOT EXISTS status ON registration
    TYPE string ASSERT $value IN ["pending", "rejected", "invited", "revoked", "redeemed"] DEFAULT ALWAYS "pending";
DEFINE FIELD IF NOT EXISTS createdAt ON registration
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD IF NOT EXISTS invitedAt ON registration
    TYPE option<datetime>;
DEFINE FIELD IF NOT EXISTS expiresAfter ON registration
    TYPE option<duration>;
DEFINE FIELD IF NOT EXISTS expiresAt ON registration
    COMPUTED IF invitedAt != NONE AND expiresAfter != NONE THEN invitedAt + expiresAfter ELSE NONE END;
DEFINE FIELD IF NOT EXISTS expired ON registration
    COMPUTED IF invitedAt != NONE AND expiresAfter != NONE THEN time::now() > invitedAt + expiresAfter ELSE false END;
DEFINE FIELD IF NOT EXISTS redeemedAt ON registration
    TYPE option<datetime>;

-- Index searchable content by date filters.
DEFINE INDEX IF NOT EXISTS postSearchTime ON TABLE post
    FIELDS time;
DEFINE INDEX IF NOT EXISTS threadSearchTime ON TABLE thread
    FIELDS time;
DEFINE INDEX IF NOT EXISTS gallerySearchTime ON TABLE gallery
    FIELDS time;
DEFINE INDEX IF NOT EXISTS linkSearchTime ON TABLE link
    FIELDS time;
DEFINE INDEX IF NOT EXISTS commentSearchTime ON TABLE comment
    FIELDS time;

-- Index error log filters and request correlation lookups.
DEFINE INDEX IF NOT EXISTS status ON TABLE error
    FIELDS status;
DEFINE INDEX IF NOT EXISTS time ON TABLE error
    FIELDS time;
DEFINE INDEX IF NOT EXISTS requestId ON TABLE error
    FIELDS request.id;

-- Record the schema version with the settings upgrade.
UPSERT migration SET version = '2026.6.7', time = time::now()
WHERE version = '2026.6.7';
COMMIT;
