BEGIN TRANSACTION;

-- Backfill deleted content status before removing the duplicate tombstone fields.
LET $postFields = (INFO FOR TABLE post).fields;
DEFINE FIELD OVERWRITE deleted ON post TYPE option<bool>;
IF $postFields.deleted != NONE {
    UPDATE post SET status = "deleted" WHERE deleted = true;
};
UPDATE post UNSET deleted;
REMOVE FIELD deleted ON post;

LET $commentFields = (INFO FOR TABLE comment).fields;
DEFINE FIELD OVERWRITE deleted ON comment TYPE option<bool>;
IF $commentFields.deleted != NONE {
    UPDATE comment SET status = "deleted" WHERE deleted = true;
};
UPDATE comment UNSET deleted;
REMOVE FIELD deleted ON comment;

LET $threadFields = (INFO FOR TABLE thread).fields;
DEFINE FIELD OVERWRITE deleted ON thread TYPE option<bool>;
IF $threadFields.deleted != NONE {
    UPDATE thread SET status = "deleted" WHERE deleted = true;
};
UPDATE thread UNSET deleted;
REMOVE FIELD deleted ON thread;

-- Add default-empty visibility tags to comments.
DEFINE FIELD IF NOT EXISTS tags ON comment
    TYPE array<string> DEFAULT ALWAYS []
    ASSERT $value.all(|$tag| $tag IN ["nsfw", "spoiler"]);
UPDATE comment SET tags = [] WHERE tags = NONE;

-- Add standard edit tracking to Gallery records.
DEFINE FIELD IF NOT EXISTS edited ON gallery
    TYPE bool DEFAULT ALWAYS false;
UPDATE gallery SET edited = false WHERE edited = NONE;
DEFINE FIELD IF NOT EXISTS timeEdited ON gallery
    TYPE option<datetime>;

-- Create the shared media-asset table with optional image-specific fields.
DEFINE TABLE IF NOT EXISTS media SCHEMAFULL;
DEFINE FIELD IF NOT EXISTS user ON media
    TYPE record<user>;
DEFINE FIELD IF NOT EXISTS category ON media
    TYPE string ASSERT $value IN ["image", "audio"];
DEFINE FIELD IF NOT EXISTS type ON media
    TYPE string ASSERT $value IN ["gif", "webp", "png", "jpeg", "mp3"];
DEFINE FIELD IF NOT EXISTS name ON media
    TYPE string DEFAULT ALWAYS "";
DEFINE FIELD IF NOT EXISTS time ON media
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD IF NOT EXISTS origin ON media
    TYPE string;
DEFINE FIELD IF NOT EXISTS url ON media
    COMPUTED string::concat(origin, "/cdn/", category, "/", record::id(id));
DEFINE FIELD IF NOT EXISTS tokens ON media
    TYPE number DEFAULT ALWAYS 25000;
DEFINE FIELD IF NOT EXISTS status ON media
    TYPE option<string> ASSERT $value = NONE OR $value IN ["active", "archived", "quarantined", "deleted"];
DEFINE FIELD IF NOT EXISTS description ON media
    TYPE option<string>;
DEFINE FIELD IF NOT EXISTS visits ON media
    TYPE option<number>;
DEFINE FIELD IF NOT EXISTS votes ON media
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS votes.positive ON media
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD IF NOT EXISTS votes.misleading ON media
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD IF NOT EXISTS votes.negative ON media
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD IF NOT EXISTS votes.awards ON media
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD IF NOT EXISTS votes.saves ON media
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD IF NOT EXISTS score ON media
    COMPUTED IF category = "image" THEN fn::calculate_score(
        votes.positive ?? [],
        votes.misleading ?? [],
        votes.negative ?? [],
        visits ?? 1
    ) ELSE NONE END;

DEFINE TABLE IF NOT EXISTS recording SCHEMAFULL;

-- Preserve image assets and rewire every typed and polymorphic reference before removing image.
LET $imageDefinition = (INFO FOR DB).tables.image;
IF $imageDefinition != NONE {
    LET $images = SELECT id, user, type, name, time, origin, tokens, status, description, visits, votes
        FROM image;
    FOR $image IN $images {
        LET $mediaId = type::record("media", record::id($image.id));
        IF !record::exists($mediaId) {
            CREATE $mediaId SET
                user = $image.user,
                category = "image",
                type = $image.type,
                name = $image.name,
                time = $image.time,
                origin = $image.origin,
                tokens = $image.tokens,
                status = $image.status,
                description = $image.description,
                visits = $image.visits,
                votes = $image.votes;
        };
    };

    DEFINE FIELD OVERWRITE images ON post
        TYPE array<record<media>> DEFAULT ALWAYS []
        ASSERT $value.all(|$image| $image.category = "image");
    DEFINE FIELD OVERWRITE images ON thread
        TYPE array<record<media>> DEFAULT ALWAYS []
        ASSERT $value.all(|$image| $image.category = "image");
    DEFINE FIELD OVERWRITE images ON draft
        TYPE array<record<media>> DEFAULT ALWAYS []
        ASSERT $value.all(|$image| $image.category = "image");
    DEFINE FIELD OVERWRITE images ON gallery
        TYPE array<record<media>> DEFAULT ALWAYS []
        ASSERT $value.all(|$image| $image.category = "image");
    UPDATE post SET images = images.map(|$image| type::record("media", record::id($image)));
    UPDATE thread SET images = images.map(|$image| type::record("media", record::id($image)));
    UPDATE draft SET images = images.map(|$image| type::record("media", record::id($image)));
    UPDATE gallery SET images = images.map(|$image| type::record("media", record::id($image)));

    DEFINE FIELD OVERWRITE context ON notification
        TYPE record<post|link|comment|user|thread|gallery|image|media|report|topic|recording>;
    UPDATE notification SET context = type::record("media", record::id(context))
        WHERE record::tb(context) = "image";
    UPDATE report SET subject = type::record("media", record::id(subject))
        WHERE record::tb(subject) = "image";
    UPDATE moderatorLog SET target = type::record("media", record::id(target))
        WHERE record::tb(target) = "image";
    DEFINE FIELD OVERWRITE context ON notification
        TYPE record<post|link|comment|user|thread|gallery|media|report|topic|recording>;

    REMOVE TABLE image;
};

-- Replace the unused audio table with Recording publication records.
REMOVE TABLE IF EXISTS audio;
DEFINE FIELD IF NOT EXISTS user ON recording
    TYPE record<user>;
DEFINE FIELD IF NOT EXISTS media ON recording
    TYPE record<media> ASSERT record::exists($value) AND $value.category = "audio"
    REFERENCE ON DELETE REJECT;
DEFINE FIELD IF NOT EXISTS title ON recording
    TYPE string ASSERT $value.len() >= 4 AND $value.len() <= 128;
DEFINE FIELD IF NOT EXISTS description ON recording
    TYPE string ASSERT $value.len() <= 256 DEFAULT ALWAYS "";
DEFINE FIELD IF NOT EXISTS tags ON recording
    TYPE array<string> DEFAULT ALWAYS []
    ASSERT $value.all(|$tag| $tag IN ["nsfw", "spoiler"]);
DEFINE FIELD IF NOT EXISTS time ON recording
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD IF NOT EXISTS topics ON recording
    TYPE array<record<topic>> ASSERT $value.len() > 0 OR $this.status = "deleted"
    REFERENCE ON DELETE REJECT;
DEFINE FIELD IF NOT EXISTS status ON recording
    TYPE string ASSERT $value IN ["active", "archived", "quarantined", "deleted"] DEFAULT ALWAYS "active";
DEFINE FIELD IF NOT EXISTS edited ON recording
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD IF NOT EXISTS timeEdited ON recording
    TYPE option<datetime>;
DEFINE FIELD IF NOT EXISTS visits ON recording
    TYPE number DEFAULT ALWAYS 1;
DEFINE FIELD IF NOT EXISTS votes ON recording
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS votes.positive ON recording
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD IF NOT EXISTS votes.misleading ON recording
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD IF NOT EXISTS votes.negative ON recording
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD IF NOT EXISTS votes.awards ON recording
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD IF NOT EXISTS votes.saves ON recording
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD IF NOT EXISTS score ON recording
    COMPUTED fn::calculate_score(votes.positive, votes.misleading, votes.negative, visits);
DEFINE INDEX IF NOT EXISTS recordingMedia ON TABLE recording
    FIELDS media UNIQUE;
DEFINE INDEX IF NOT EXISTS recordingTitleSearch ON TABLE recording
    FIELDS title FULLTEXT ANALYZER relevanceSearch BM25 HIGHLIGHTS;
DEFINE INDEX IF NOT EXISTS recordingDescriptionSearch ON TABLE recording
    FIELDS description FULLTEXT ANALYZER relevanceSearch BM25 HIGHLIGHTS;
DEFINE INDEX IF NOT EXISTS recordingSearchTime ON TABLE recording
    FIELDS time;
DEFINE EVENT IF NOT EXISTS ensureTopics ON recording WHEN $event = "CREATE" THEN {
    FOR $topic IN $after.topics {
        IF !record::exists($topic) {
            CREATE $topic;
        }
    };
};

-- Add Recording to the common moderation-state projection and subject contract.
DEFINE FIELD OVERWRITE moderation ON recording COMPUTED (
    SELECT locked, slowed
    FROM ONLY moderation
    WHERE subject = $parent.id
    LIMIT 1
) ?? {};
DEFINE FIELD OVERWRITE subject ON moderation
    TYPE record<post | link | gallery | comment | thread | recording>
    ASSERT record::exists($value)
    REFERENCE ON DELETE CASCADE;

-- Return an empty moderation object for content without a moderation record.
DEFINE FIELD OVERWRITE moderation ON post COMPUTED (
    SELECT locked, slowed
    FROM ONLY moderation
    WHERE subject = $parent.id
    LIMIT 1
) ?? {};
DEFINE FIELD OVERWRITE moderation ON link COMPUTED (
    SELECT locked, slowed
    FROM ONLY moderation
    WHERE subject = $parent.id
    LIMIT 1
) ?? {};
DEFINE FIELD OVERWRITE moderation ON comment COMPUTED (
    SELECT locked, slowed
    FROM ONLY moderation
    WHERE subject = $parent.id
    LIMIT 1
) ?? {};
DEFINE FIELD OVERWRITE moderation ON thread COMPUTED (
    SELECT locked, slowed
    FROM ONLY moderation
    WHERE subject = $parent.id
    LIMIT 1
) ?? {};
DEFINE FIELD OVERWRITE moderation ON gallery COMPUTED (
    SELECT locked, slowed
    FROM ONLY moderation
    WHERE subject = $parent.id
    LIMIT 1
) ?? {};

-- Allow media assets and Recording publications as notification contexts.
DEFINE FIELD OVERWRITE context ON notification
    TYPE record<post|link|comment|user|thread|gallery|media|report|topic|recording>;

-- Support Recording discussions and retain the page after refunding its audio.
DEFINE FIELD OVERWRITE context ON comment
    TYPE record<post | link | gallery | recording> ASSERT record::exists($value)
    REFERENCE ON DELETE REJECT;
DEFINE FIELD OVERWRITE replyTo ON comment
    TYPE record<post | link | gallery | recording | comment>;
DEFINE FIELD IF NOT EXISTS comments ON recording
    COMPUTED <~(comment FIELD context);
DEFINE FIELD OVERWRITE media ON recording
    TYPE option<record<media>>
    ASSERT $value = NONE OR (record::exists($value) AND $value.category = "audio")
    REFERENCE ON DELETE UNSET;

-- Include published Recordings in topic summaries and aggregate feeds.
DEFINE FIELD IF NOT EXISTS recordings ON topic
    COMPUTED <~(recording FIELD topics);
DEFINE FIELD OVERWRITE firstUsed ON topic
    COMPUTED time::min(array::filter(array::union(array::union(array::union(array::union(posts.time ?? [], threads.time ?? []), galleries.time ?? []), links.time ?? []), recordings.time ?? []), |$value| $value != NONE));
DEFINE TABLE OVERWRITE discover AS
SELECT id, id AS sourceId, time,
    fn::calculate_score(votes.positive, votes.misleading, votes.negative, visits) AS score,
    user, topics
FROM post, thread, gallery, link, recording
WHERE IF id IS NONE THEN false ELSE (
    (record::tb(id) = 'post' AND status = 'active')
    OR (record::tb(id) = 'thread' AND replyTo = NONE AND status = 'active')
    OR (record::tb(id) = 'gallery' AND status = 'active')
    OR (record::tb(id) = 'link' AND status = 'active')
    OR (record::tb(id) = 'recording' AND status = 'active')
) END;
DEFINE FIELD OVERWRITE hot ON discover
    COMPUTED fn::sort_hot(score, time, time::now());
DEFINE FIELD OVERWRITE types ON feed
    TYPE array<string> DEFAULT ALWAYS []
    ASSERT $value.all(|$type| $type IN ["post", "link", "thread", "gallery", "recording"]);

-- Remove the deleted flag from thread traversal results.
DEFINE FUNCTION OVERWRITE fn::thread_ancestors($threadId: record<thread>, $remaining: int) -> array<object> {
    IF $remaining <= 0 {
        LET $parent = (SELECT VALUE replyTo FROM ONLY $threadId);
        RETURN IF $parent != NONE { [{ id: "thread:load_more" }] } ELSE { [] };
    };
    LET $thread = SELECT id, replyTo FROM ONLY $threadId;
    IF $thread.replyTo = NONE {
        RETURN [];
    };
    LET $parent = (
        SELECT id, user.{id, name, roles}, content, tags, time, edited, timeEdited, visits, votes, score, status, moderation, replies
        FROM ONLY $thread.replyTo
    );
    LET $ancestors = fn::thread_ancestors($thread.replyTo, $remaining - 1);
    RETURN $ancestors.concat([$parent]);
};

DEFINE FUNCTION OVERWRITE fn::thread_chain($parent: record<thread>, $remaining: int) -> array<object> {
    LET $nextId = (
        SELECT VALUE id FROM ONLY thread
        WHERE replyTo = $parent
        ORDER BY score DESC, id ASC LIMIT 1
    );
    IF $nextId = NONE {
        RETURN [];
    };
    IF $remaining <= 0 {
        RETURN [{ id: "thread:load_more" }];
    };
    LET $next = (
        SELECT id, user.{id, name, roles}, content, tags, time, edited, timeEdited, visits, votes, score, status, replyTo, moderation, replies
        FROM ONLY $nextId
    );
    LET $tail = fn::thread_chain($nextId, $remaining - 1);
    RETURN [$next].concat($tail);
};

-- Default the maximum number of images on newly published threads.
DEFINE FIELD IF NOT EXISTS media.images.attachments.threadLimit ON appSettings
    TYPE int DEFAULT ALWAYS 3 ASSERT $value >= 1 AND $value <= 10;
UPDATE appSettings SET media.images.attachments.threadLimit = 3
WHERE media.images.attachments.threadLimit = NONE;

UPSERT migration SET version = '2026.7.0', time = time::now()
WHERE version = '2026.7.0';
COMMIT;
