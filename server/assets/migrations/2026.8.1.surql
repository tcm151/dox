BEGIN TRANSACTION;

-- Align settings schema defaults with the Classic Forum profile.
DEFINE FIELD OVERWRITE feeds.saved ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD OVERWRITE feeds.links ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD OVERWRITE feeds.threads ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD OVERWRITE links.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD OVERWRITE threads.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD OVERWRITE tokens.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;

-- Add publication controls, disabled by default for new and existing installations.
DEFINE FIELD IF NOT EXISTS publications ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS publications.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
UPDATE appSettings SET publications.enabled = false
WHERE publications.enabled = NONE;

-- Allow community threads to be configured independently from publication posts.
DEFINE FIELD IF NOT EXISTS publications.threads ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS publications.threads.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
UPDATE appSettings SET publications.threads.enabled = false
WHERE publications.threads.enabled = NONE;

-- Add independent private-site access, defaulting existing installations to public.
DEFINE FIELD IF NOT EXISTS admin.access ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS admin.access.private ON appSettings
    TYPE bool DEFAULT ALWAYS false;
UPDATE appSettings SET admin.access.private = false
WHERE admin.access.private = NONE;

-- Open the admin setup tutorial until it has been completed.
DEFINE FIELD IF NOT EXISTS admin.setup ON appSettings
    TYPE bool DEFAULT ALWAYS false;
UPDATE appSettings SET admin.setup = false
WHERE admin.setup = NONE;

-- Add explicit semantic alternate colors using the current light-mode tints as defaults.
DEFINE FIELD IF NOT EXISTS appearance.colors.linkAlt ON appSettings
    TYPE string DEFAULT ALWAYS "#D0EAFE" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.infoAlt ON appSettings
    TYPE string DEFAULT ALWAYS "#DBDAF1" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.successAlt ON appSettings
    TYPE string DEFAULT ALWAYS "#BEF3E4" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.warningAlt ON appSettings
    TYPE string DEFAULT ALWAYS "#FFECBA" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD IF NOT EXISTS appearance.colors.dangerAlt ON appSettings
    TYPE string DEFAULT ALWAYS "#FDD7CF" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
UPDATE appSettings SET
    appearance.colors.linkAlt = appearance.colors.linkAlt ?? "#D0EAFE",
    appearance.colors.infoAlt = appearance.colors.infoAlt ?? "#DBDAF1",
    appearance.colors.successAlt = appearance.colors.successAlt ?? "#BEF3E4",
    appearance.colors.warningAlt = appearance.colors.warningAlt ?? "#FFECBA",
    appearance.colors.dangerAlt = appearance.colors.dangerAlt ?? "#FDD7CF"
WHERE appearance.colors.linkAlt = NONE
    OR appearance.colors.infoAlt = NONE
    OR appearance.colors.successAlt = NONE
    OR appearance.colors.warningAlt = NONE
    OR appearance.colors.dangerAlt = NONE;

-- Add publication identity and optional post links without changing existing personal posts.
DEFINE TABLE IF NOT EXISTS publication SCHEMAFULL;
DEFINE FIELD IF NOT EXISTS name ON publication
    TYPE string ASSERT $value.len() >= 1 AND $value.len() <= 128;
DEFINE FIELD IF NOT EXISTS description ON publication
    TYPE option<string>;
DEFINE FIELD IF NOT EXISTS status ON publication
    TYPE string
    ASSERT $value IN ["active", "closed"]
        AND ($value != "active" OR ($this.owner != NONE AND $this.owner != user:deleted))
    DEFAULT ALWAYS "active";
DEFINE FIELD IF NOT EXISTS owner ON publication
    TYPE record<user>
    ASSERT record::exists($value) AND ($value != user:deleted OR $this.status = "closed")
    REFERENCE ON DELETE REJECT;
DEFINE FIELD IF NOT EXISTS contributors ON publication
    TYPE array<record<user>> DEFAULT ALWAYS []
    REFERENCE ON DELETE UNSET;
DEFINE FIELD IF NOT EXISTS createdAt ON publication
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD IF NOT EXISTS updatedAt ON publication
    TYPE option<datetime>;
DEFINE INDEX IF NOT EXISTS publicationOwner ON TABLE publication
    FIELDS owner;

-- Track publication membership and access tier independently of content record type.
DEFINE TABLE IF NOT EXISTS publicationContent SCHEMAFULL;
DEFINE FIELD IF NOT EXISTS publication ON publicationContent
    TYPE record<publication>
    ASSERT record::exists($value)
        AND ($this.requiredTier = NONE OR record::exists($this.requiredTier))
    REFERENCE ON DELETE REJECT;
DEFINE FIELD IF NOT EXISTS content ON publicationContent
    TYPE record<post|link|gallery|recording>
    ASSERT record::exists($value)
    REFERENCE ON DELETE CASCADE;
DEFINE FIELD IF NOT EXISTS requiredTier ON publicationContent
    TYPE option<record<subscriptionTier>>
    REFERENCE ON DELETE REJECT;
-- Store an author-written public preview separately from gated content.
DEFINE FIELD IF NOT EXISTS publicExcerpt ON publicationContent
    TYPE option<string>
    ASSERT $value = NONE OR $this.requiredTier != NONE;
DEFINE FIELD IF NOT EXISTS createdAt ON publicationContent
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE INDEX IF NOT EXISTS publicationContentPublication ON TABLE publicationContent
    FIELDS publication;
DEFINE INDEX IF NOT EXISTS publicationContentItem ON TABLE publicationContent
    FIELDS content UNIQUE;

-- Expose supported publication-content associations as computed back-references.
DEFINE FIELD IF NOT EXISTS access ON post
    COMPUTED (
        SELECT requiredTier.{name, level} AS tier, publicExcerpt
        FROM ONLY publicationContent
        WHERE content = $parent.id
        AND requiredTier != NONE
        LIMIT 1
    );
DEFINE FIELD IF NOT EXISTS access ON link
    COMPUTED (
        SELECT requiredTier.{name, level} AS tier, publicExcerpt
        FROM ONLY publicationContent
        WHERE content = $parent.id
        AND requiredTier != NONE
        LIMIT 1
    );
DEFINE FIELD IF NOT EXISTS access ON recording
    COMPUTED (
        SELECT requiredTier.{name, level} AS tier, publicExcerpt
        FROM ONLY publicationContent
        WHERE content = $parent.id
        AND requiredTier != NONE
        LIMIT 1
    );
DEFINE FIELD IF NOT EXISTS access ON gallery
    COMPUTED (
        SELECT requiredTier.{name, level} AS tier, publicExcerpt
        FROM ONLY publicationContent
        WHERE content = $parent.id
        AND requiredTier != NONE
        LIMIT 1
    );

-- Backfill the publication-author role for existing owners and contributors.
FOR $publication IN (SELECT owner, contributors FROM publication) {
    IF $publication.owner != user:deleted {
        UPDATE $publication.owner SET roles = array::union(roles, ["author"]);
    };
    FOR $contributor IN $publication.contributors {
        UPDATE $contributor SET roles = array::union(roles, ["author"]);
    };
};

-- Add one shared ordered tier ladder for memberships and publication-content access.
DEFINE TABLE IF NOT EXISTS subscriptionTier SCHEMAFULL;
DEFINE FIELD IF NOT EXISTS name ON subscriptionTier
    TYPE string ASSERT $value.len() >= 1 AND $value.len() <= 128;
DEFINE FIELD IF NOT EXISTS level ON subscriptionTier
    TYPE int ASSERT $value > 0;
DEFINE FIELD IF NOT EXISTS createdAt ON subscriptionTier
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE INDEX IF NOT EXISTS subscriptionTierName ON TABLE subscriptionTier
    FIELDS name UNIQUE;
DEFINE INDEX IF NOT EXISTS subscriptionTierLevel ON TABLE subscriptionTier
    FIELDS level UNIQUE;

-- Seed Basic and attach existing membership Products to the shared tier ladder.
IF !record::exists(subscriptionTier:basic) {
    CREATE subscriptionTier:basic SET
        name = "Basic",
        level = 1;
};

-- Allow recurring membership Products to reference a shared subscription tier.
DEFINE FIELD IF NOT EXISTS fulfillment.tier ON product
    TYPE option<record<subscriptionTier>>
    ASSERT $value = NONE OR (
        record::exists($value)
        AND $this.type = "membership"
        AND $this.billing.mode = "subscription"
    );
UPDATE product SET fulfillment.tier = subscriptionTier:basic
WHERE type = "membership" AND fulfillment.tier != subscriptionTier:basic;

-- Remove topics after their final content association is removed unless moderators remain.
DEFINE FUNCTION OVERWRITE fn::prune_empty_topics($topics: array<record<topic>>) {
    FOR $topic IN $topics {
        IF record::exists($topic)
            AND $topic.posts.len() = 0
            AND $topic.threads.len() = 0
            AND $topic.galleries.len() = 0
            AND $topic.links.len() = 0
            AND $topic.recordings.len() = 0
            AND $topic.moderators.len() = 0 {
            DELETE $topic;
        };
    };
};
DEFINE EVENT OVERWRITE pruneEmptyTopics ON post
    WHEN $event = "DELETE" OR ($event = "UPDATE" AND $before.topics != $after.topics)
    THEN { fn::prune_empty_topics($before.topics); };
DEFINE EVENT OVERWRITE pruneEmptyTopics ON thread
    WHEN $event = "DELETE" OR ($event = "UPDATE" AND $before.topics != $after.topics)
    THEN { fn::prune_empty_topics($before.topics); };
DEFINE EVENT OVERWRITE pruneEmptyTopics ON gallery
    WHEN $event = "DELETE" OR ($event = "UPDATE" AND $before.topics != $after.topics)
    THEN { fn::prune_empty_topics($before.topics); };
DEFINE EVENT OVERWRITE pruneEmptyTopics ON link
    WHEN $event = "DELETE" OR ($event = "UPDATE" AND $before.topics != $after.topics)
    THEN { fn::prune_empty_topics($before.topics); };
DEFINE EVENT OVERWRITE pruneEmptyTopics ON recording
    WHEN $event = "DELETE" OR ($event = "UPDATE" AND $before.topics != $after.topics)
    THEN { fn::prune_empty_topics($before.topics); };

-- Remove pins orphaned by earlier content deletion and cascade future deletions.
DELETE pin WHERE !record::exists(item);
DEFINE FIELD OVERWRITE item ON pin
    TYPE record<post|thread|gallery|link>
    REFERENCE ON DELETE CASCADE;

-- Add Link, Thread, Gallery, and Recording draft fields while preserving existing Post drafts.
DEFINE FIELD IF NOT EXISTS type ON draft
    TYPE option<string> ASSERT $value = NONE OR $value IN ["post", "link", "thread", "gallery", "recording"];
DEFINE FIELD OVERWRITE title ON draft
    TYPE option<string> ASSERT $value = NONE OR $value.len() <= 128;
DEFINE FIELD OVERWRITE content ON draft
    TYPE option<string>;
DEFINE FIELD IF NOT EXISTS url ON draft
    TYPE option<string>;
DEFINE FIELD IF NOT EXISTS description ON draft
    TYPE option<string>;
DEFINE FIELD IF NOT EXISTS requiredTier ON draft
    TYPE option<record<subscriptionTier>>
    REFERENCE ON DELETE REJECT;
DEFINE FIELD IF NOT EXISTS publicExcerpt ON draft
    TYPE option<string>
    ASSERT $value = NONE OR $this.requiredTier != NONE;
DEFINE FIELD IF NOT EXISTS quote ON draft
    TYPE option<record<thread>>
    REFERENCE ON DELETE UNSET;
DEFINE FIELD IF NOT EXISTS media ON draft
    TYPE option<record<media>>
    ASSERT $value = NONE OR (record::exists($value) AND $value.category = "audio")
    REFERENCE ON DELETE UNSET;
UPDATE draft SET type = "post"
WHERE type = NONE;
DEFINE FIELD OVERWRITE type ON draft
    TYPE string ASSERT $value IN ["post", "link", "thread", "gallery", "recording"] DEFAULT ALWAYS "post";

-- Record the 2026.8.1 migration version.
UPSERT migration SET version = '2026.8.1', time = time::now()
WHERE version = '2026.8.1';
COMMIT;
