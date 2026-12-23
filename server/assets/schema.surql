-- ------------------------------
-- TABLE: migrations
-- ------------------------------
DEFINE TABLE migration SCHEMAFULL;
DEFINE FIELD version ON migration
    TYPE string;
DEFINE FIELD time ON migration
    TYPE datetime DEFAULT ALWAYS time::now();

DEFINE INDEX version ON migration
    FIELDS version UNIQUE;

CREATE ONLY migration SET version = $version;


-- ------------------------------
-- FUNCTIONS
-- ------------------------------
DEFINE FUNCTION fn::sort_hot($score: number, $created_at: datetime, $as_of: datetime, $window: option<int>) -> number {
    LET $age_seconds = time::unix($as_of) - time::unix($created_at);
    LET $age_factor = IF $window = NONE {
        math::max([1, $age_seconds / 3600])
    } ELSE {
        1 + math::max([0, <float>$age_seconds / 3600]) / <float>$window
    };
    RETURN <float>$score / math::pow($age_factor, 2);
};
DEFINE FUNCTION fn::calculate_score(
    $positive: array<record<user>>,
    $misleading: array<record<user>>,
    $negative: array<record<user>>,
    $visits: number
) -> number {
    RETURN ($positive.len() - (<float>$misleading.len()/2) - $negative.len()) * $visits;
};
DEFINE FUNCTION fn::http($status: int, $message: string) {
    THROW string::concat("APP_ERROR:", <string>$status, ":", $message);
};
DEFINE FUNCTION fn::can_view_profile($owner: record<user>, $viewer: option<record<user>>) -> bool {
    LET $visibility = (
        SELECT VALUE privacy.profile
        FROM ONLY userSettings
        WHERE user = $owner
    );
    RETURN $visibility = "public"
    OR ($visibility = "members" AND $viewer != NONE)
    OR ($visibility = "private" AND $viewer = $owner)
    OR ($viewer != NONE AND $viewer.roles CONTAINS "admin");
};

DEFINE ANALYZER IF NOT EXISTS relevanceSearch
    TOKENIZERS camel, class
    FILTERS lowercase, ascii, snowball(english);


-- ------------------------------
-- TABLE: account
-- ------------------------------
DEFINE TABLE account SCHEMAFULL;
DEFINE FIELD email ON account
    TYPE string ASSERT string::is_email($value);
DEFINE FIELD password ON account
    TYPE string;
DEFINE FIELD user ON account
    TYPE record<user>;

DEFINE INDEX email ON account
    FIELDS email UNIQUE;
DEFINE INDEX user ON account
    FIELDS user UNIQUE;


-- ------------------------------
-- TABLE: user
-- ------------------------------
DEFINE TABLE user SCHEMAFULL;
DEFINE FIELD name ON user
    TYPE string ASSERT $value = /^[\w]{3,32}$/;
DEFINE FIELD link ON user
    TYPE option<string>;
DEFINE FIELD description on user
    TYPE option<string>;
DEFINE FIELD photo ON user
    TYPE option<record<media>>
    ASSERT $value = NONE OR (record::exists($value) AND $value.linked = $this.id)
    REFERENCE ON DELETE UNSET;
DEFINE FIELD dateJoined ON user
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD topics ON user
    TYPE array<record<topic>> DEFAULT ALWAYS [];
DEFINE FIELD feeds ON user
    TYPE array<record<feed>> DEFAULT ALWAYS []
    REFERENCE ON DELETE UNSET;
-- TODO(0186) derive followers from following while preserving existing relationships and votes.
DEFINE FIELD followers ON user
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD following ON user
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD tokens ON user
    TYPE int DEFAULT ALWAYS 256 ASSERT $value >= 0 AND $value <= 65536;
DEFINE FIELD roles ON user
    TYPE array<string> DEFAULT ALWAYS [];
DEFINE FIELD traits ON user
    TYPE array<string> DEFAULT ALWAYS [];
DEFINE FIELD visits ON user
    TYPE number DEFAULT ALWAYS 1;
DEFINE FIELD votes ON user
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD votes.positive ON user
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.misleading ON user
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.negative ON user
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.awards ON user
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.saves ON user
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD score ON user
    COMPUTED fn::calculate_score(votes.positive, votes.misleading, votes.negative, visits);

DEFINE INDEX name ON user
    FIELDS name UNIQUE;


-- ------------------------------
-- TABLE: session
-- ------------------------------
DEFINE TABLE session SCHEMAFULL;
DEFINE FIELD account ON session
    TYPE record<account>;
DEFINE FIELD time ON session
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD invalidated ON session
    TYPE bool DEFAULT ALWAYS false;


-- ------------------------------
-- TABLE: topic
-- ------------------------------
DEFINE TABLE topic SCHEMAFULL;
DEFINE FIELD description ON topic
    TYPE option<string>;
DEFINE FIELD photo ON topic
    TYPE option<record<media>>
    ASSERT $value = NONE OR (record::exists($value) AND $value.linked = $this.id)
    REFERENCE ON DELETE UNSET;
DEFINE FIELD rules ON topic
    TYPE option<string>;
DEFINE FIELD status ON topic
    TYPE string ASSERT $value IN ["active", "locked"] DEFAULT ALWAYS "active";
DEFINE FIELD moderation ON topic
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD moderation.maxPostInterval ON topic
    TYPE number DEFAULT ALWAYS 60 ASSERT $value >= 0 AND $value <= 3600;
DEFINE FIELD moderation.priorityReportThreshold ON topic
    TYPE number DEFAULT ALWAYS 5 ASSERT $value >= 1 AND $value <= 100;
DEFINE FIELD posts ON topic
    COMPUTED <~(post FIELD topics);
DEFINE FIELD threads ON topic
    COMPUTED <~(thread FIELD topics);
DEFINE FIELD galleries ON topic
    COMPUTED <~(gallery FIELD topics);
DEFINE FIELD links ON topic
    COMPUTED <~(link FIELD topics);
DEFINE FIELD recordings ON topic
    COMPUTED <~(recording FIELD topics);
DEFINE FIELD visits ON topic
    TYPE number DEFAULT ALWAYS 1;
DEFINE FIELD followers ON topic
    COMPUTED SELECT VALUE id FROM user WHERE topics CONTAINS $parent.id;
DEFINE FIELD moderators ON topic
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD firstUsed ON topic
    COMPUTED time::min(array::filter(array::union(array::union(array::union(array::union(posts.time ?? [], threads.time ?? []), galleries.time ?? []), links.time ?? []), recordings.time ?? []), |$value| $value != NONE));
DEFINE FIELD votes.positive ON topic
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.misleading ON topic
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.negative ON topic
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD score ON topic
    COMPUTED fn::calculate_score(votes.positive, votes.misleading, votes.negative, visits);

-- ------------------------------
-- FUNCTIONS: topic
-- ------------------------------
DEFINE FUNCTION fn::prune_empty_topics($topics: array<record<topic>>) {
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

-- ------------------------------
-- TABLE: publication
-- ------------------------------
DEFINE TABLE publication SCHEMAFULL;
DEFINE FIELD name ON publication
    TYPE string ASSERT $value.len() >= 1 AND $value.len() <= 128;
DEFINE FIELD description ON publication
    TYPE option<string>;
DEFINE FIELD prompt ON publication
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD prompt.visible ON publication
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD prompt.heading ON publication
    TYPE option<string> ASSERT $value = NONE OR $value.len() <= 128;
DEFINE FIELD prompt.message ON publication
    TYPE option<string> ASSERT $value = NONE OR $value.len() <= 512;
DEFINE FIELD status ON publication
    TYPE string
    ASSERT $value IN ["active", "closed"]
        AND ($value != "active" OR ($this.owner != NONE AND $this.owner != user:deleted))
    DEFAULT ALWAYS "active";
DEFINE FIELD owner ON publication
    TYPE record<user>
    ASSERT record::exists($value) AND ($value != user:deleted OR $this.status = "closed")
    REFERENCE ON DELETE REJECT;
DEFINE FIELD contributors ON publication
    TYPE array<record<user>> DEFAULT ALWAYS []
    REFERENCE ON DELETE UNSET;
DEFINE FIELD createdAt ON publication
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD updatedAt ON publication
    TYPE option<datetime>;

DEFINE INDEX publicationOwner ON TABLE publication
    FIELDS owner;

-- ------------------------------
-- TABLE: publicationContent
-- ------------------------------
DEFINE TABLE publicationContent SCHEMAFULL;
DEFINE FIELD publication ON publicationContent
    TYPE record<publication>
    ASSERT record::exists($value)
        AND ($this.requiredTier = NONE OR record::exists($this.requiredTier))
    REFERENCE ON DELETE REJECT;
DEFINE FIELD content ON publicationContent
    TYPE record<post|link|gallery|recording>
    ASSERT record::exists($value)
    REFERENCE ON DELETE CASCADE;
DEFINE FIELD requiredTier ON publicationContent
    TYPE option<record<subscriptionTier>>
    REFERENCE ON DELETE REJECT;
DEFINE FIELD publicExcerpt ON publicationContent
    TYPE option<string>
    ASSERT $value = NONE OR $this.requiredTier != NONE;
DEFINE FIELD createdAt ON publicationContent
    TYPE datetime DEFAULT ALWAYS time::now();

DEFINE INDEX publicationContentPublication ON TABLE publicationContent
    FIELDS publication;
DEFINE INDEX publicationContentItem ON TABLE publicationContent
    FIELDS content UNIQUE;


-- ------------------------------
-- TABLE: post
-- ------------------------------
DEFINE TABLE post SCHEMAFULL;
DEFINE FIELD access ON post
    COMPUTED (
        SELECT requiredTier.{name, level} AS tier, publicExcerpt
        FROM ONLY publicationContent
        WHERE content = $parent.id
        AND requiredTier != NONE
        LIMIT 1
    );
DEFINE FIELD user ON post
    TYPE record<user>;
DEFINE FIELD title ON post
    TYPE string ASSERT $value = /.{4,128}/;
DEFINE FIELD content ON post
    TYPE string;
DEFINE FIELD tags ON post
    TYPE array<string> DEFAULT ALWAYS []
    ASSERT $value.all(|$tag| $tag IN ["nsfw", "spoiler"]);
DEFINE FIELD time ON post
    TYPE datetime DEFAULT ALWAYS time::now();
-- TODO(0187) allow replyTo for links, galleries, and recordings.
DEFINE FIELD replyTo ON post
    TYPE option<record<post>>;
DEFINE FIELD topics ON post
    TYPE array<record<topic>> DEFAULT ALWAYS []
    REFERENCE ON DELETE REJECT;
DEFINE FIELD comments ON post
    COMPUTED <~(comment FIELD context);
DEFINE FIELD moderation ON post COMPUTED (
    SELECT locked, slowed
    FROM ONLY moderation
    WHERE subject = $parent.id
    LIMIT 1
) ?? {};
DEFINE FIELD images ON post
    TYPE array<record<media>> DEFAULT ALWAYS []
    ASSERT $value.all(|$image| $image.category = "image" AND $image.linked = NONE);
DEFINE FIELD previewImage ON post
    TYPE option<record<media>>
    ASSERT $value = NONE OR (
        $this.images CONTAINS $value AND record::exists($value) AND $value.category = "image"
    )
    REFERENCE ON DELETE UNSET;
DEFINE FIELD status ON post
    TYPE string ASSERT $value IN ["active", "archived", "quarantined", "deleted"] DEFAULT ALWAYS "active";
DEFINE FIELD edited ON post
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD timeEdited ON post
    TYPE option<datetime>;
DEFINE FIELD visits ON post
    TYPE number DEFAULT ALWAYS 1;
DEFINE FIELD votes ON post
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD votes.positive ON post
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.misleading ON post
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.negative ON post
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.awards ON post
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.saves ON post
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD score ON post
    COMPUTED (votes.positive.len() - (<float>votes.misleading.len()/2) - votes.negative.len()) * visits;

DEFINE INDEX IF NOT EXISTS postTitleSearch ON TABLE post
    FIELDS title FULLTEXT ANALYZER relevanceSearch BM25 HIGHLIGHTS;
DEFINE INDEX IF NOT EXISTS postContentSearch ON TABLE post
    FIELDS content FULLTEXT ANALYZER relevanceSearch BM25 HIGHLIGHTS;
DEFINE INDEX IF NOT EXISTS postSearchTime ON TABLE post
    FIELDS time;

DEFINE EVENT ensureTopics ON post WHEN $event = 'CREATE' THEN {
    FOR $topic in $after.topics {
        IF !record::exists($topic) {
            CREATE $topic;
        }
    };
};
DEFINE EVENT pruneEmptyTopics ON post
    WHEN $event = "DELETE" OR ($event = "UPDATE" AND $before.topics != $after.topics)
    THEN { fn::prune_empty_topics($before.topics); };

-- ------------------------------
-- TABLE: link
-- ------------------------------
DEFINE TABLE link SCHEMAFULL;
DEFINE FIELD access ON link
    COMPUTED (
        SELECT requiredTier.{name, level} AS tier, publicExcerpt
        FROM ONLY publicationContent
        WHERE content = $parent.id
        AND requiredTier != NONE
        LIMIT 1
    );
DEFINE FIELD user ON link
    TYPE record<user>;
DEFINE FIELD title ON link
    TYPE string ASSERT $value.len() >= 4 AND $value.len() <= 128;
DEFINE FIELD url ON link
    TYPE string ASSERT $value.len() <= 2048;
DEFINE FIELD description ON link
    TYPE string ASSERT $value.len() <= 256 DEFAULT ALWAYS "";
DEFINE FIELD preview ON link
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD preview.title ON link
    TYPE option<string> ASSERT $value = NONE OR $value.len() <= 512;
DEFINE FIELD preview.description ON link
    TYPE option<string> ASSERT $value = NONE OR $value.len() <= 256;
DEFINE FIELD preview.canonicalUrl ON link
    TYPE option<string> ASSERT $value = NONE OR $value.len() <= 2048;
DEFINE FIELD preview.imageUrl ON link
    TYPE option<string> ASSERT $value = NONE OR $value.len() <= 2048;
DEFINE FIELD time ON link
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD tags ON link
    TYPE array<string> DEFAULT ALWAYS []
    ASSERT $value.all(|$tag| $tag IN ["nsfw", "spoiler"]);
DEFINE FIELD topics ON link
    TYPE array<record<topic>> DEFAULT ALWAYS []
    REFERENCE ON DELETE REJECT;
DEFINE FIELD comments ON link
    COMPUTED <~(comment FIELD context);
DEFINE FIELD moderation ON link COMPUTED (
    SELECT locked, slowed
    FROM ONLY moderation
    WHERE subject = $parent.id
    LIMIT 1
) ?? {};
DEFINE FIELD status ON link
    TYPE string ASSERT $value IN ["active", "archived", "quarantined", "deleted"] DEFAULT ALWAYS "active";
DEFINE FIELD edited ON link
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD timeEdited ON link
    TYPE option<datetime>;
DEFINE FIELD visits ON link
    TYPE number DEFAULT ALWAYS 1;
DEFINE FIELD votes ON link
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD votes.positive ON link
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.misleading ON link
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.negative ON link
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.awards ON link
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.saves ON link
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD score ON link
    COMPUTED (votes.positive.len() - (<float>votes.misleading.len()/2) - votes.negative.len()) * visits;

DEFINE INDEX IF NOT EXISTS linkTitleSearch ON TABLE link
    FIELDS title FULLTEXT ANALYZER relevanceSearch BM25 HIGHLIGHTS;
DEFINE INDEX IF NOT EXISTS linkDescriptionSearch ON TABLE link
    FIELDS description FULLTEXT ANALYZER relevanceSearch BM25 HIGHLIGHTS;
DEFINE INDEX IF NOT EXISTS linkSearchTime ON TABLE link
    FIELDS time;

DEFINE EVENT ensureTopics ON link WHEN $event = 'CREATE' THEN {
    FOR $topic in $after.topics {
        IF !record::exists($topic) {
            CREATE $topic;
        }
    };
};
DEFINE EVENT pruneEmptyTopics ON link
    WHEN $event = "DELETE" OR ($event = "UPDATE" AND $before.topics != $after.topics)
    THEN { fn::prune_empty_topics($before.topics); };


-- ------------------------------
-- TABLE: draft
-- ------------------------------
DEFINE TABLE draft SCHEMAFULL;
DEFINE FIELD user ON draft
    TYPE record<user>;
DEFINE FIELD type ON draft
    TYPE string ASSERT $value IN ["post", "link", "thread", "gallery", "recording"] DEFAULT ALWAYS "post";
DEFINE FIELD title ON draft
    TYPE option<string> ASSERT $value = NONE OR $value.len() <= 128;
DEFINE FIELD content ON draft
    TYPE option<string>;
DEFINE FIELD url ON draft
    TYPE option<string>;
DEFINE FIELD description ON draft
    TYPE option<string>;
DEFINE FIELD requiredTier ON draft
    TYPE option<record<subscriptionTier>>
    REFERENCE ON DELETE REJECT;
DEFINE FIELD publicExcerpt ON draft
    TYPE option<string>
    ASSERT $value = NONE OR $this.requiredTier != NONE;
DEFINE FIELD quote ON draft
    TYPE option<record<thread>>
    REFERENCE ON DELETE UNSET;
DEFINE FIELD tags ON draft
    TYPE array<string> DEFAULT ALWAYS []
    ASSERT $value.all(|$tag| $tag IN ["nsfw", "spoiler"]);
DEFINE FIELD time ON draft
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD replyTo ON draft
    TYPE option<record<post>>;
DEFINE FIELD topics ON draft
    TYPE array<record<topic>> DEFAULT ALWAYS [];
DEFINE FIELD images ON draft
    TYPE array<record<media>> DEFAULT ALWAYS []
    ASSERT $value.all(|$image| $image.category = "image" AND $image.linked = NONE);
DEFINE FIELD previewImage ON draft
    TYPE option<record<media>>
    ASSERT $value = NONE OR (
        $this.type = "post" AND $this.images CONTAINS $value
        AND record::exists($value) AND $value.category = "image"
    )
    REFERENCE ON DELETE UNSET;
DEFINE FIELD media ON draft
    TYPE option<record<media>>
    ASSERT $value = NONE OR (record::exists($value) AND $value.category = "audio")
    REFERENCE ON DELETE UNSET;


-- ------------------------------
-- TABLE: comment
-- ------------------------------
DEFINE TABLE comment SCHEMAFULL;
DEFINE FIELD user ON comment
    TYPE record<user>;
-- TODO lots of test failures hitting ON DELETE REJECT for some reason
DEFINE FIELD context ON comment
    TYPE record<post|link|gallery|recording>
    ASSERT record::exists($value)
    REFERENCE ON DELETE REJECT;
DEFINE FIELD content ON comment
    TYPE string;
DEFINE FIELD tags ON comment
    TYPE array<string> DEFAULT ALWAYS []
    ASSERT $value.all(|$tag| $tag IN ["nsfw", "spoiler"]);
DEFINE FIELD time ON comment
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD replyTo ON comment
    TYPE record<post | link | gallery | recording | comment>;
-- TODO could add <~(comment FIELD replyTo) for easier lookup of replies
DEFINE FIELD status ON comment
    TYPE string ASSERT $value IN ["active", "archived", "quarantined", "deleted"] DEFAULT ALWAYS "active";
DEFINE FIELD edited ON comment
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD timeEdited ON comment
    TYPE option<datetime>;
DEFINE FIELD votes.positive ON comment
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.misleading ON comment
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.negative ON comment
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.awards ON comment
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD score ON comment
    COMPUTED fn::calculate_score(votes.positive, votes.misleading, votes.negative, 1);
DEFINE FIELD moderation ON comment COMPUTED (
    SELECT locked, slowed
    FROM ONLY moderation
    WHERE subject = $parent.id
    LIMIT 1
) ?? {};

DEFINE INDEX IF NOT EXISTS commentContentSearch ON TABLE comment
    FIELDS content FULLTEXT ANALYZER relevanceSearch BM25 HIGHLIGHTS;
DEFINE INDEX IF NOT EXISTS commentSearchTime ON TABLE comment
    FIELDS time;


-- ------------------------------
-- TABLE: thread
-- ------------------------------
DEFINE TABLE thread SCHEMAFULL;
-- TODO review all record fields and assign REFERENCE and ON DELETE policy
DEFINE FIELD user ON thread
    TYPE record<user>; 
DEFINE FIELD content ON thread
    TYPE string ASSERT $value = /.{4,512}/;
DEFINE FIELD tags ON thread
    TYPE array<string> DEFAULT ALWAYS []
    ASSERT $value.all(|$tag| $tag IN ["nsfw", "spoiler"]);
DEFINE FIELD time ON thread
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD quote ON thread
    TYPE option<record<thread>> ASSERT $value = NONE OR record::exists($value)
    REFERENCE ON DELETE UNSET;
DEFINE FIELD quotes ON thread
    COMPUTED <~(thread FIELD quote);
DEFINE FIELD replyTo ON thread
    TYPE option<record<thread>> ASSERT $value = NONE OR record::exists($value)
    REFERENCE ON DELETE REJECT;
DEFINE FIELD replies ON thread
    COMPUTED <~(thread FIELD replyTo);
DEFINE FIELD moderation ON thread COMPUTED (
    SELECT locked, slowed
    FROM ONLY moderation
    WHERE subject = $parent.id
    LIMIT 1
) ?? {};
DEFINE FIELD topics ON thread
    TYPE array<record<topic>> DEFAULT ALWAYS []
    REFERENCE ON DELETE REJECT;
DEFINE FIELD images ON thread
    TYPE array<record<media>> DEFAULT ALWAYS []
    ASSERT $value.all(|$image| $image.category = "image" AND $image.linked = NONE);
DEFINE FIELD status ON thread
    TYPE string ASSERT $value IN ["active", "archived", "quarantined", "deleted"] DEFAULT ALWAYS "active";
DEFINE FIELD edited ON thread
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD timeEdited ON thread
    TYPE option<datetime>;
DEFINE FIELD visits ON thread
    TYPE number DEFAULT ALWAYS 1;
DEFINE FIELD votes ON thread
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD votes.positive ON thread
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.misleading ON thread
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.negative ON thread
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.awards ON thread
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.saves ON thread
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD score ON thread
    COMPUTED fn::calculate_score(votes.positive, votes.misleading, votes.negative, visits);

DEFINE INDEX IF NOT EXISTS threadContentSearch ON TABLE thread
    FIELDS content FULLTEXT ANALYZER relevanceSearch BM25 HIGHLIGHTS;
DEFINE INDEX IF NOT EXISTS threadSearchTime ON TABLE thread
    FIELDS time;

DEFINE EVENT ensureTopics ON thread WHEN $event = 'CREATE' THEN {
    FOR $topic in $after.topics {
        IF !record::exists($topic) {
            CREATE $topic;
        }
    };
};
DEFINE EVENT pruneEmptyTopics ON thread
    WHEN $event = "DELETE" OR ($event = "UPDATE" AND $before.topics != $after.topics)
    THEN { fn::prune_empty_topics($before.topics); };


-- ------------------------------
-- TABLE: media
-- ------------------------------
DEFINE TABLE media SCHEMAFULL;
DEFINE FIELD user ON media
    TYPE record<user>;
DEFINE FIELD category ON media
    TYPE string ASSERT $value IN ["image", "audio"] AND ($value = "image" OR $this.linked = NONE);
DEFINE FIELD linked ON media
    TYPE option<record> READONLY;
DEFINE FIELD type ON media
    TYPE string ASSERT $value IN ["gif", "webp", "png", "jpeg", "mp3"];
DEFINE FIELD name ON media
    TYPE string DEFAULT ALWAYS "";
DEFINE FIELD time ON media
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD origin ON media
    TYPE string;
DEFINE FIELD url ON media
    COMPUTED string::concat(origin, "/cdn/", category, "/", record::id(id));
DEFINE FIELD tokens ON media
    TYPE number;
DEFINE FIELD status ON media
    TYPE option<string> ASSERT $value = NONE OR $value IN ["active", "archived", "quarantined", "deleted"];
DEFINE FIELD description ON media
    TYPE option<string>;
DEFINE FIELD visits ON media
    TYPE option<number>;
DEFINE FIELD votes ON media
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD votes.positive ON media
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.misleading ON media
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.negative ON media
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.awards ON media
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.saves ON media
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD score ON media
    COMPUTED IF category = "image" THEN fn::calculate_score(
        votes.positive ?? [],
        votes.misleading ?? [],
        votes.negative ?? [],
        visits ?? 1
    ) ELSE NONE END;

-- ------------------------------
-- TABLE: recording
-- ------------------------------
DEFINE TABLE recording SCHEMAFULL;
DEFINE FIELD access ON recording
    COMPUTED (
        SELECT requiredTier.{name, level} AS tier, publicExcerpt
        FROM ONLY publicationContent
        WHERE content = $parent.id
        AND requiredTier != NONE
        LIMIT 1
    );
DEFINE FIELD user ON recording
    TYPE record<user>;
DEFINE FIELD media ON recording
    TYPE option<record<media>>
    ASSERT $value = NONE OR (record::exists($value) AND $value.category = "audio")
    REFERENCE ON DELETE UNSET;
DEFINE FIELD comments ON recording
    COMPUTED <~(comment FIELD context);
DEFINE FIELD title ON recording
    TYPE string ASSERT $value.len() >= 4 AND $value.len() <= 128;
DEFINE FIELD description ON recording
    TYPE string ASSERT $value.len() <= 256 DEFAULT ALWAYS "";
DEFINE FIELD tags ON recording
    TYPE array<string> DEFAULT ALWAYS []
    ASSERT $value.all(|$tag| $tag IN ["nsfw", "spoiler"]);
DEFINE FIELD time ON recording
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD topics ON recording
    TYPE array<record<topic>> ASSERT $value.len() > 0 OR $this.status = "deleted"
    REFERENCE ON DELETE REJECT;
DEFINE FIELD moderation ON recording COMPUTED (
    SELECT locked, slowed
    FROM ONLY moderation
    WHERE subject = $parent.id
    LIMIT 1
) ?? {};
DEFINE FIELD status ON recording
    TYPE string ASSERT $value IN ["active", "archived", "quarantined", "deleted"] DEFAULT ALWAYS "active";
DEFINE FIELD edited ON recording
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD timeEdited ON recording
    TYPE option<datetime>;
DEFINE FIELD visits ON recording
    TYPE number DEFAULT ALWAYS 1;
DEFINE FIELD votes ON recording
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD votes.positive ON recording
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.misleading ON recording
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.negative ON recording
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.awards ON recording
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.saves ON recording
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD score ON recording
    COMPUTED fn::calculate_score(votes.positive, votes.misleading, votes.negative, visits);

DEFINE INDEX recordingMedia ON TABLE recording
    FIELDS media UNIQUE;
DEFINE INDEX recordingTitleSearch ON TABLE recording
    FIELDS title FULLTEXT ANALYZER relevanceSearch BM25 HIGHLIGHTS;
DEFINE INDEX recordingDescriptionSearch ON TABLE recording
    FIELDS description FULLTEXT ANALYZER relevanceSearch BM25 HIGHLIGHTS;
DEFINE INDEX recordingSearchTime ON TABLE recording
    FIELDS time;
DEFINE EVENT ensureTopics ON recording WHEN $event = "CREATE" THEN {
    FOR $topic IN $after.topics {
        IF !record::exists($topic) {
            CREATE $topic;
        }
    };
};
DEFINE EVENT pruneEmptyTopics ON recording
    WHEN $event = "DELETE" OR ($event = "UPDATE" AND $before.topics != $after.topics)
    THEN { fn::prune_empty_topics($before.topics); };


-- ------------------------------
-- TABLE: gallery
-- ------------------------------
DEFINE TABLE gallery SCHEMAFULL;
DEFINE FIELD access ON gallery
    COMPUTED (
        SELECT requiredTier.{name, level} AS tier, publicExcerpt
        FROM ONLY publicationContent
        WHERE content = $parent.id
        AND requiredTier != NONE
        LIMIT 1
    );
DEFINE FIELD user ON gallery
    TYPE record<user>;
DEFINE FIELD title ON gallery
    TYPE string ASSERT $value.len() >= 4 AND $value.len() <= 128 DEFAULT ALWAYS "Gallery";
DEFINE FIELD description ON gallery
    TYPE string ASSERT $value.len() <= 256 DEFAULT ALWAYS "";
DEFINE FIELD tags ON gallery
    TYPE array<string> DEFAULT ALWAYS []
    ASSERT $value.all(|$tag| $tag IN ["nsfw", "spoiler"]);
DEFINE FIELD time ON gallery
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD topics ON gallery
    TYPE array<record<topic>> DEFAULT ALWAYS []
    REFERENCE ON DELETE REJECT;
DEFINE FIELD comments ON gallery
    COMPUTED <~(comment FIELD context);
DEFINE FIELD moderation ON gallery COMPUTED (
    SELECT locked, slowed
    FROM ONLY moderation
    WHERE subject = $parent.id
    LIMIT 1
) ?? {};
DEFINE FIELD images ON gallery
    TYPE array<record<media>> DEFAULT ALWAYS []
    ASSERT $value.all(|$image| $image.category = "image" AND $image.linked = NONE);
DEFINE FIELD status ON gallery
    TYPE string ASSERT $value IN ["active", "archived", "quarantined", "deleted"] DEFAULT ALWAYS "active";
DEFINE FIELD edited ON gallery
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD timeEdited ON gallery
    TYPE option<datetime>;
DEFINE FIELD visits ON gallery
    TYPE number DEFAULT ALWAYS 1;
DEFINE FIELD votes ON gallery
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD votes.positive ON gallery
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.misleading ON gallery
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.negative ON gallery
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.awards ON gallery
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD votes.saves ON gallery
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD score ON gallery
    COMPUTED fn::calculate_score(votes.positive, votes.misleading, votes.negative, visits);

DEFINE INDEX IF NOT EXISTS galleryTitleSearch ON TABLE gallery
    FIELDS title FULLTEXT ANALYZER relevanceSearch BM25 HIGHLIGHTS;
DEFINE INDEX IF NOT EXISTS galleryDescriptionSearch ON TABLE gallery
    FIELDS description FULLTEXT ANALYZER relevanceSearch BM25 HIGHLIGHTS;
DEFINE INDEX IF NOT EXISTS gallerySearchTime ON TABLE gallery
    FIELDS time;

DEFINE EVENT ensureTopics ON gallery WHEN $event = 'CREATE' THEN {
    FOR $topic IN $after.topics {
        IF !record::exists($topic) {
            CREATE $topic;
        }
    };
};
DEFINE EVENT pruneEmptyTopics ON gallery
    WHEN $event = "DELETE" OR ($event = "UPDATE" AND $before.topics != $after.topics)
    THEN { fn::prune_empty_topics($before.topics); };

-- ------------------------------
-- TABLE: discover
-- ------------------------------
DEFINE TABLE discover AS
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
DEFINE FIELD hot ON discover
    COMPUTED fn::sort_hot(score, time, time::now(), appSettings:default.feeds.hot.window);

-- ------------------------------
-- TABLE: feed
-- ------------------------------
DEFINE TABLE feed SCHEMAFULL;
DEFINE FIELD author ON feed
    TYPE record<user>;
DEFINE FIELD followers ON feed
    COMPUTED <~(user FIELD feeds);
DEFINE FIELD name ON feed
    TYPE string ASSERT $value.len() > 0;
DEFINE FIELD description ON feed
    TYPE string ASSERT $value.len() > 0 AND $value.len() <= 256;
DEFINE FIELD visibility ON feed
    TYPE string DEFAULT ALWAYS "private" ASSERT $value IN ["private", "public"];
DEFINE FIELD users ON feed
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD topics ON feed
    TYPE array<record<topic>> DEFAULT ALWAYS [];
DEFINE FIELD types ON feed
    TYPE array<string> DEFAULT ALWAYS []
    ASSERT $value.all(|$type| $type IN ["post", "link", "thread", "gallery", "recording"]);
DEFINE FIELD mode ON feed
    TYPE string DEFAULT ALWAYS "any" ASSERT $value IN ["any", "all"];
DEFINE FIELD sort ON feed
    TYPE string DEFAULT ALWAYS "hot" ASSERT $value IN ["new", "hot", "top"];
DEFINE FIELD time ON feed
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD updated ON feed
    TYPE option<datetime>;
DEFINE INDEX feedName ON TABLE feed
    FIELDS author, name UNIQUE;

-- ------------------------------
-- TABLE: mediaTrash
-- ------------------------------
DEFINE TABLE mediaTrash SCHEMAFULL;
DEFINE FIELD type ON mediaTrash
    TYPE string ASSERT $value IN ["image", "audio"];
DEFINE FIELD extension ON mediaTrash
    TYPE string ASSERT $value IN ["gif", "webp", "png", "jpeg", "mp3"];
DEFINE FIELD time ON mediaTrash
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD attempts ON mediaTrash
    TYPE int DEFAULT ALWAYS 0 ASSERT $value >= 0;
DEFINE FIELD retryAfter ON mediaTrash
    TYPE option<datetime>;
DEFINE FIELD lastError ON mediaTrash
    TYPE option<string> ASSERT $value = NONE OR $value.len() <= 1024;


-- ------------------------------
-- TABLE: pin
-- ------------------------------
DEFINE TABLE pin SCHEMAFULL;
DEFINE FIELD item ON pin
    TYPE record<post|thread|gallery|link>
    REFERENCE ON DELETE CASCADE;
DEFINE FIELD scope ON pin
    TYPE string ASSERT $value IN ["app", "topic"] DEFAULT ALWAYS "app";
DEFINE FIELD topic ON pin
    TYPE option<record<topic>> REFERENCE ON DELETE CASCADE;
DEFINE FIELD user ON pin
    TYPE record<user>;
DEFINE FIELD active ON pin
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD time ON pin
    TYPE datetime DEFAULT ALWAYS time::now();

DEFINE INDEX pinItemScopeTopic ON TABLE pin
    FIELDS item, scope, topic UNIQUE;
DEFINE INDEX pinScopeTopicActive ON TABLE pin
    FIELDS scope, topic, active;


-- ------------------------------
-- TABLE: notification
-- ------------------------------
DEFINE TABLE notification SCHEMAFULL;
DEFINE FIELD recipient ON notification
    TYPE record<user>;
DEFINE FIELD context ON notification
    TYPE record<post|link|comment|user|thread|gallery|media|report|topic|recording>;
DEFINE FIELD message ON notification
    TYPE string;
DEFINE FIELD time ON notification
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD viewed ON notification
    TYPE bool DEFAULT ALWAYS false;


-- ------------------------------
-- TABLE: alert
-- ------------------------------
DEFINE TABLE alert SCHEMAFULL;
DEFINE FIELD user ON alert
    TYPE record<user>
    REFERENCE ON DELETE CASCADE;
DEFINE FIELD target ON alert
    TYPE record<user|topic|publication>
    REFERENCE ON DELETE CASCADE;

DEFINE INDEX userAlert ON TABLE alert
    FIELDS user, target UNIQUE;

-- ------------------------------
-- TABLE: userSettings
-- ------------------------------
DEFINE TABLE userSettings SCHEMAFULL;
DEFINE FIELD user ON userSettings
    TYPE record<user>;
DEFINE FIELD feed ON userSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD feed.type ON userSettings
    TYPE string DEFAULT ALWAYS "popular" ASSERT $value IN ["popular", "following", "mutuals"];
DEFINE FIELD feed.sort ON userSettings
    TYPE string DEFAULT ALWAYS "hot" ASSERT $value IN ["new", "hot", "top"];
DEFINE FIELD comments ON userSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD comments.sort ON userSettings
    TYPE string DEFAULT ALWAYS "hot" ASSERT $value IN ["new", "hot", "top"];
DEFINE FIELD content.visibility ON userSettings
    TYPE object FLEXIBLE DEFAULT ALWAYS {};
DEFINE FIELD content.filters ON userSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD content.filters.muted ON userSettings
    TYPE array<record<user | topic>> DEFAULT ALWAYS [];
DEFINE FIELD content.filters.blocked ON userSettings
    TYPE array<record<user | topic>> DEFAULT ALWAYS [];
DEFINE FIELD privacy ON userSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD privacy.profile ON userSettings
    TYPE string DEFAULT ALWAYS "public" ASSERT $value IN ["public", "members", "private"];
DEFINE FIELD ui ON userSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD ui.hoverAnimations ON userSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD ui.hintDuration ON userSettings
    TYPE number DEFAULT ALWAYS 2500;
DEFINE FIELD ui.colorMode ON userSettings
    TYPE string DEFAULT ALWAYS "default" ASSERT $value IN ["default", "light", "dark"];
DEFINE FIELD notifications ON userSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD notifications.inApp ON userSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD notifications.email ON userSettings
    TYPE bool DEFAULT ALWAYS false;

DEFINE INDEX userSettingsUser ON TABLE userSettings
    FIELDS user UNIQUE;


-- ------------------------------
-- TABLE: feedback
-- ------------------------------
DEFINE TABLE feedback SCHEMAFULL;
DEFINE FIELD user ON feedback
    TYPE option<record<user>>;
DEFINE FIELD content ON feedback
    TYPE string;
DEFINE FIELD time ON feedback
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD dismissed ON feedback
    TYPE bool DEFAULT ALWAYS false;


-- ------------------------------
-- TABLE: report
-- ------------------------------
DEFINE TABLE report SCHEMAFULL;
DEFINE FIELD subject ON report
    TYPE record;
DEFINE FIELD owner ON report
    COMPUTED IF subject.user != NONE THEN subject.user.{ id, name } ELSE subject.{ id, name } END;
DEFINE FIELD topics ON report
    COMPUTED array::union(subject.topics ?? [], subject.context.topics ?? []);
DEFINE FIELD moderator ON report
    TYPE option<record<user>>;
DEFINE FIELD time ON report
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD complaints ON report
    TYPE array<object> DEFAULT ALWAYS [];
DEFINE FIELD complaints.*.user ON report
    TYPE record<user>;
DEFINE FIELD complaints.*.reason ON report
    TYPE string;
DEFINE FIELD complaints.*.time ON report
    TYPE datetime;
DEFINE FIELD status ON report
    TYPE string ASSERT $value IN ["pending", "removed", "appealed", "denied", "closed"] DEFAULT ALWAYS "pending";
DEFINE FIELD history ON report
    TYPE array<object> DEFAULT ALWAYS [];
DEFINE FIELD history.*.action ON report
    TYPE string;
DEFINE FIELD history.*.message ON report
    TYPE option<string> ASSERT $value.len() > 0;
DEFINE FIELD history.*.user ON report
    TYPE record<user>;
DEFINE FIELD history.*.time ON report
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD history.*.changes ON report
    TYPE object FLEXIBLE;

DEFINE INDEX subject ON TABLE report
    FIELDS subject UNIQUE;


-- ------------------------------
-- TABLE: moderation
-- ------------------------------
DEFINE TABLE moderation SCHEMAFULL;
DEFINE FIELD subject ON moderation
    TYPE record<post | link | gallery | comment | thread | recording>
    ASSERT record::exists($value)
    REFERENCE ON DELETE CASCADE;
DEFINE FIELD locked ON moderation
    TYPE option<string> ASSERT $value = NONE OR $value = "item";
DEFINE FIELD slowed ON moderation
    TYPE option<int> ASSERT $value = NONE OR $value > 0;

DEFINE INDEX subject ON TABLE moderation
    FIELDS subject UNIQUE;


-- ------------------------------
-- FUNCTIONS: thread
-- ------------------------------
DEFINE FUNCTION fn::thread_ancestors($threadId: record<thread>, $remaining: int) -> array<object> {
    IF $threadId.replyTo = NONE {
        RETURN [];
    };
    IF $remaining <= 0 {
        RETURN [{ id: "thread:load_more" }];
    };
    LET $parent = (
        SELECT id, user.{id, name, roles}, content, tags, time, edited, timeEdited,
            visits, votes, score, status, moderation, replies,
            images.{id, url, description}
        FROM ONLY $threadId.replyTo
    );
    LET $ancestors = fn::thread_ancestors($threadId.replyTo, $remaining-1);
    RETURN $ancestors + [$parent];
};

DEFINE FUNCTION fn::thread_chain($parent: record<thread>, $remaining: int) -> array<object> {
    IF $remaining <= 0 AND $parent.replies.len() > 0 {
        RETURN [{ id: "thread:load_more" }];
    };
    LET $bestReply = (
        SELECT id, user.{id, name, roles}, content, tags, time, edited, timeEdited,
            visits, votes, score, status, replyTo, moderation, replies,
            images.{id, url, description}
        FROM ONLY thread
        WHERE replyTo = $parent
        ORDER BY score DESC, id ASC LIMIT 1
    );
    IF $bestReply = NONE {
        RETURN [];
    };
    LET $tail = fn::thread_chain($bestReply.id, $remaining-1);
    RETURN [$bestReply].concat($tail);
};

DEFINE FUNCTION fn::thread_replies($directReplies: array<object>, $remaining: int) -> array<object> {
    IF $directReplies.len() = 0 {
        RETURN [];
    };
    LET $firstReply = $directReplies.first();
    LET $chain = fn::thread_chain($firstReply.id, $remaining);
    LET $firstReply = object::extend($firstReply, { chain: $chain });
    LET $tail = fn::thread_replies($directReplies.slice(1, $directReplies.len()), $remaining);
    RETURN [$firstReply].concat($tail);
};


-- ------------------------------
-- TABLE: moderatorLog
-- ------------------------------
DEFINE TABLE moderatorLog SCHEMAFULL;
DEFINE FIELD actor ON moderatorLog
    TYPE record<user>;
DEFINE FIELD action ON moderatorLog
    TYPE string;
DEFINE FIELD target ON moderatorLog
    TYPE record;
DEFINE FIELD details ON moderatorLog
    TYPE object FLEXIBLE DEFAULT {};
DEFINE FIELD time ON moderatorLog
    TYPE datetime DEFAULT ALWAYS time::now();

DEFINE INDEX moderatorLogTime ON TABLE moderatorLog
    FIELDS time;
DEFINE INDEX moderatorLogActor ON TABLE moderatorLog
    FIELDS actor;
DEFINE INDEX moderatorLogTarget ON TABLE moderatorLog
    FIELDS target;

DEFINE EVENT moderatorLogReportUpdate ON report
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


-- ------------------------------
-- TABLE: accountConfirmation
-- ------------------------------
DEFINE TABLE accountConfirmation SCHEMAFULL;
DEFINE FIELD account ON accountConfirmation
    TYPE record<account>;
DEFINE FIELD time ON accountConfirmation
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD used ON accountConfirmation
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD expired ON accountConfirmation
    COMPUTED time::now() > time + 15m;


-- ------------------------------
-- TABLE: passwordReset
-- ------------------------------
DEFINE TABLE passwordReset SCHEMAFULL;
DEFINE FIELD account ON passwordReset
    TYPE record<account>;
DEFINE FIELD time ON passwordReset
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD used ON passwordReset
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD expired ON passwordReset
    COMPUTED time::now() > time + 15m;


-- ------------------------------
-- TABLE: referralClaim
-- ------------------------------
DEFINE TABLE referralClaim SCHEMAFULL;
DEFINE FIELD claimant ON referralClaim
    TYPE record<user>;
DEFINE FIELD recipient ON referralClaim
    TYPE record<user>;
DEFINE FIELD time ON referralClaim
    TYPE datetime DEFAULT ALWAYS time::now();

DEFINE INDEX claimant ON referralClaim
    FIELDS claimant UNIQUE;


-- ------------------------------
-- TABLE: registration
-- ------------------------------
DEFINE TABLE registration SCHEMAFULL;
DEFINE FIELD email ON registration
    TYPE string ASSERT string::is_email($value);
DEFINE FIELD message ON registration
    TYPE option<string> ASSERT $value = NONE OR $value.len() <= 2000;
DEFINE FIELD status ON registration
    TYPE string ASSERT $value IN ["pending", "rejected", "invited", "revoked", "redeemed"] DEFAULT ALWAYS "pending";
DEFINE FIELD createdAt ON registration
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD invitedAt ON registration
    TYPE option<datetime>;
DEFINE FIELD expiresAfter ON registration
    TYPE option<duration>;
DEFINE FIELD expiresAt ON registration
    COMPUTED IF invitedAt != NONE AND expiresAfter != NONE THEN invitedAt + expiresAfter ELSE NONE END;
DEFINE FIELD expired ON registration
    COMPUTED IF invitedAt != NONE AND expiresAfter != NONE THEN time::now() > invitedAt + expiresAfter ELSE false END;
DEFINE FIELD redeemedAt ON registration
    TYPE option<datetime>;

-- ------------------------------
-- TABLE: moderationRequest
-- ------------------------------
DEFINE TABLE moderationRequest SCHEMAFULL;
DEFINE FIELD user ON moderationRequest
    TYPE record<user>;
DEFINE FIELD topic ON moderationRequest
    TYPE record<topic>;
DEFINE FIELD approvals ON moderationRequest
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD denials ON moderationRequest
    TYPE array<record<user>> DEFAULT ALWAYS [];
DEFINE FIELD closed ON moderationRequest
    TYPE bool DEFAULT ALWAYS false;

DEFINE INDEX user_topic ON moderationRequest
    FIELDS user, topic UNIQUE;

DEFINE EVENT moderatorLogRequestApproval ON moderationRequest
    WHEN $event = 'UPDATE' AND $after.approvals.len() > $before.approvals.len()
    THEN {
        CREATE moderatorLog SET
            actor = array::last($after.approvals),
            action = 'moderation.request.approved',
            target = $after.id,
            details = { topic: $after.topic, applicant: $after.user };
    };
DEFINE EVENT moderatorLogRequestDenial ON moderationRequest
    WHEN $event = 'UPDATE' AND $after.denials.len() > $before.denials.len()
    THEN {
        CREATE moderatorLog SET
            actor = array::last($after.denials),
            action = 'moderation.request.denied',
            target = $after.id,
            details = { topic: $after.topic, applicant: $after.user };
    };


-- ------------------------------
-- TABLE: scheduledEmail
-- ------------------------------
DEFINE TABLE scheduledEmail SCHEMAFULL;
DEFINE FIELD status ON scheduledEmail
    TYPE string;
DEFINE FIELD time ON scheduledEmail
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD attempts ON scheduledEmail
    TYPE number DEFAULT ALWAYS 0;
DEFINE FIELD recipient ON scheduledEmail
    TYPE string ASSERT string::is_email($value);
DEFINE FIELD subject ON scheduledEmail
    TYPE string;
DEFINE FIELD text ON scheduledEmail
    TYPE option<string>;
DEFINE FIELD html ON scheduledEmail
    TYPE option<string>;


-- ------------------------------
-- TABLE: scheduledTask
-- ------------------------------
DEFINE TABLE scheduledTask SCHEMAFULL;
DEFINE FIELD paused ON scheduledTask
    TYPE bool DEFAULT false;
DEFINE FIELD interval ON scheduledTask
    TYPE number DEFAULT 600000;
DEFINE FIELD updatedAt ON scheduledTask
    TYPE datetime DEFAULT time::now();
DEFINE FIELD updatedBy ON scheduledTask
    TYPE option<record<user>>
    REFERENCE ON DELETE UNSET;
DEFINE FIELD runs ON scheduledTask
    TYPE array<object> DEFAULT ALWAYS [];
DEFINE FIELD runs.*.id ON scheduledTask
    TYPE string;
DEFINE FIELD runs.*.trigger ON scheduledTask
    TYPE string ASSERT $value IN ["startup", "interval", "manual"];
DEFINE FIELD runs.*.actor ON scheduledTask
    TYPE option<record<user>>;
DEFINE FIELD runs.*.startedAt ON scheduledTask
    TYPE datetime;
DEFINE FIELD runs.*.completedAt ON scheduledTask
    TYPE datetime;
DEFINE FIELD runs.*.outcome ON scheduledTask
    TYPE string ASSERT $value IN ["success", "failure", "skipped"];


-- ------------------------------
-- TABLE: developerQuery
-- ------------------------------
DEFINE TABLE developerQuery SCHEMAFULL;
DEFINE FIELD user ON developerQuery
    TYPE record<user>;
DEFINE FIELD sql ON developerQuery
    TYPE string;
DEFINE FIELD results ON developerQuery
    TYPE any;
DEFINE FIELD time ON developerQuery
    TYPE datetime DEFAULT ALWAYS time::now();


-- ------------------------------
-- TABLE: error
-- ------------------------------
DEFINE TABLE error SCHEMAFULL;
DEFINE FIELD status ON error
    TYPE number;
DEFINE FIELD description ON error
    TYPE string;
DEFINE FIELD request ON error
    TYPE object FLEXIBLE;
DEFINE FIELD time ON error
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE FIELD user ON error
    TYPE record|string;
DEFINE FIELD stack ON error
    TYPE string;
DEFINE FIELD data ON error
    TYPE object FLEXIBLE;

DEFINE INDEX status ON TABLE error
    FIELDS status;
DEFINE INDEX time ON TABLE error
    FIELDS time;
DEFINE INDEX requestId ON TABLE error
    FIELDS request.id;

-- ------------------------------
-- TABLE: appSettings
-- ------------------------------
DEFINE TABLE appSettings SCHEMAFULL;
DEFINE FIELD about ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD about.summary ON appSettings
    TYPE string DEFAULT ALWAYS "";
DEFINE FIELD appearance ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD appearance.mode ON appSettings
    TYPE string DEFAULT ALWAYS "light" ASSERT $value IN ["light", "dark"];
DEFINE FIELD appearance.allowModeSwitch ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD appearance.colors ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD appearance.colors.primary ON appSettings
    TYPE string DEFAULT ALWAYS "#2D2E42" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD appearance.colors.secondary ON appSettings
    TYPE string DEFAULT ALWAYS "#6A6C77" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD appearance.colors.link ON appSettings
    TYPE string DEFAULT ALWAYS "#78C3FB" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD appearance.colors.info ON appSettings
    TYPE string DEFAULT ALWAYS "#8783D1" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD appearance.colors.success ON appSettings
    TYPE string DEFAULT ALWAYS "#1FAD83" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD appearance.colors.warning ON appSettings
    TYPE string DEFAULT ALWAYS "#FFBF1A" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD appearance.colors.danger ON appSettings
    TYPE string DEFAULT ALWAYS "#F55D3E" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD appearance.colors.linkAlt ON appSettings
    TYPE string DEFAULT ALWAYS "#D0EAFE" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD appearance.colors.infoAlt ON appSettings
    TYPE string DEFAULT ALWAYS "#DBDAF1" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD appearance.colors.successAlt ON appSettings
    TYPE string DEFAULT ALWAYS "#BEF3E4" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD appearance.colors.warningAlt ON appSettings
    TYPE string DEFAULT ALWAYS "#FFECBA" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD appearance.colors.dangerAlt ON appSettings
    TYPE string DEFAULT ALWAYS "#FDD7CF" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD appearance.colors.light ON appSettings
    TYPE string DEFAULT ALWAYS "#FAFAFA" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD appearance.colors.dark ON appSettings
    TYPE string DEFAULT ALWAYS "#2D2E42" ASSERT $value = /^#[0-9A-Fa-f]{6}$/;
DEFINE FIELD email ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD email.support ON appSettings
    TYPE string DEFAULT ALWAYS "";
DEFINE FIELD email.additional ON appSettings
    TYPE string DEFAULT ALWAYS "";
DEFINE FIELD email.spool ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD email.spool.dailyLimit ON appSettings
    TYPE int DEFAULT ALWAYS 100 ASSERT $value >= 1 AND $value <= 100000;
DEFINE FIELD email.spool.batchLimit ON appSettings
    TYPE int DEFAULT ALWAYS 10 ASSERT $value >= 1 AND $value <= 1000;
DEFINE FIELD email.spool.maxRetries ON appSettings
    TYPE int DEFAULT ALWAYS 3 ASSERT $value >= 0 AND $value <= 10;
DEFINE FIELD admin ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD admin.access ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD admin.access.private ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD admin.accounts ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD admin.accounts.usernameChanges ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD admin.accounts.changeCooldown ON appSettings
    TYPE duration DEFAULT ALWAYS 30d
    ASSERT $value >= 0s AND $value <= 1y;
DEFINE FIELD admin.accounts.sessionDuration ON appSettings
    TYPE duration DEFAULT ALWAYS 7d
    ASSERT $value >= 1d AND $value <= 30d;
DEFINE FIELD admin.registration ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD admin.registration.mode ON appSettings
    TYPE string ASSERT $value IN ["public", "request", "invite"] DEFAULT ALWAYS "public";
DEFINE FIELD admin.registration.inviteExpiry ON appSettings
    TYPE string ASSERT $value = "" OR $value = /^(?:\d+(?:ns|us|ms|s|m|h|d|w|y))+$/ DEFAULT ALWAYS "";
DEFINE FIELD admin.setup ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD moderation ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD moderation.perTopic ON appSettings
    TYPE int DEFAULT ALWAYS 3 ASSERT $value >= 0;
DEFINE FIELD moderation.threshold ON appSettings
    TYPE int DEFAULT ALWAYS 2 ASSERT $value >= 1;
DEFINE FIELD moderation.slowModes ON appSettings
    TYPE array<int> DEFAULT ALWAYS [30, 60, 300, 900]
    ASSERT $value.all(|$interval| $interval > 0);
DEFINE FIELD content ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD content.visibility ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD content.visibility.nsfw ON appSettings
    TYPE string DEFAULT ALWAYS "mask" ASSERT $value IN ["show", "mask", "filter"];
DEFINE FIELD content.visibility.spoiler ON appSettings
    TYPE string DEFAULT ALWAYS "mask" ASSERT $value IN ["show", "mask", "filter"];
DEFINE FIELD voting ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD voting.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD voting.misleading ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD voting.negative ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD topics ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD topics.perSubmission ON appSettings
    TYPE int DEFAULT ALWAYS 3 ASSERT $value >= 0 AND $value <= 5;
DEFINE FIELD topics.restrict ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD topics.allowed ON appSettings
    TYPE array<string> DEFAULT ALWAYS [];
DEFINE FIELD feeds ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD feeds.search ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD feeds.discover ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD feeds.saved ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD feeds.topics ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD feeds.posts ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD feeds.links ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD feeds.threads ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD feeds.images ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD feeds.audio ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD feeds.video ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD feeds.polls ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD feeds.hot ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD feeds.hot.recency ON appSettings
    TYPE int DEFAULT ALWAYS 24 ASSERT $value >= 1 AND $value <= 720;
DEFINE FIELD feeds.hot.window ON appSettings
    TYPE option<int> ASSERT $value = NONE OR ($value >= 1 AND $value <= 720);
DEFINE FIELD posts ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD posts.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD links ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD links.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD threads ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD threads.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD publications ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD publications.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD publications.contributors ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD publications.home ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD publications.feed ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD publications.threads ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD publications.threads.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD media ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD media.tokens ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD media.tokens.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD media.images ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD media.images.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD media.images.uploadLimit ON appSettings
    TYPE int DEFAULT ALWAYS 10 ASSERT $value >= 0 AND $value <= 100;
DEFINE FIELD media.images.attachments ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD media.images.attachments.posts ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD media.images.attachments.threads ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD media.images.attachments.threadLimit ON appSettings
    TYPE int DEFAULT ALWAYS 3 ASSERT $value >= 1 AND $value <= 10;
DEFINE FIELD media.gallery ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD media.gallery.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD media.audio ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD media.audio.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD media.audio.uploadLimit ON appSettings
    TYPE int DEFAULT ALWAYS 100 ASSERT $value >= 0 AND $value <= 500;
DEFINE FIELD media.video ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD media.video.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD media.video.uploadLimit ON appSettings
    TYPE int DEFAULT ALWAYS 500 ASSERT $value >= 0;
DEFINE FIELD polls ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD polls.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD tokens ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD tokens.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD payments ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD payments.checkout ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD payments.checkout.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD payments.store ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD payments.store.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD payments.products ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD payments.products.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD payments.subscriptions ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD payments.subscriptions.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD payments.provider ON appSettings
    TYPE option<string>;
DEFINE FIELD misc ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD misc.feedback ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD misc.feedback.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD misc.feedback.allowAnonymous ON appSettings
    TYPE bool DEFAULT ALWAYS false;

IF !record::exists(appSettings:default) {
    CREATE appSettings:default;
};


-- ------------------------------
-- TABLE: product
-- ------------------------------
DEFINE TABLE product SCHEMAFULL;
DEFINE FIELD type ON product
    TYPE string;
DEFINE FIELD status ON product
    TYPE string ASSERT $value IN ["draft", "active", "archived"] DEFAULT "draft";
DEFINE FIELD key ON product
    TYPE string;
DEFINE FIELD version ON product
    TYPE int ASSERT $value > 0;
DEFINE FIELD name ON product
    TYPE string;
DEFINE FIELD price ON product
    TYPE int ASSERT $value >= 0;
DEFINE FIELD billing ON product
    TYPE object;
DEFINE FIELD billing.mode ON product
    TYPE string ASSERT $value IN ["payment", "subscription"];
DEFINE FIELD billing.interval ON product
    TYPE option<string> ASSERT $value = NONE OR $value IN ["week", "month", "year"];
DEFINE FIELD fulfillment ON product
    TYPE object FLEXIBLE;
DEFINE FIELD fulfillment.tier ON product
    TYPE option<record<subscriptionTier>>
    ASSERT $value = NONE OR (
        record::exists($value)
        AND $this.type = "membership"
        AND $this.billing.mode = "subscription"
    );
DEFINE FIELD createdAt ON product
    TYPE datetime DEFAULT ALWAYS time::now();

DEFINE INDEX productVersion ON TABLE product
    FIELDS key, version UNIQUE;

-- ------------------------------
-- TABLE: subscriptionTier
-- ------------------------------
DEFINE TABLE subscriptionTier SCHEMAFULL;
DEFINE FIELD name ON subscriptionTier
    TYPE string ASSERT $value.len() >= 1 AND $value.len() <= 128;
DEFINE FIELD level ON subscriptionTier
    TYPE int ASSERT $value > 0;
DEFINE FIELD createdAt ON subscriptionTier
    TYPE datetime DEFAULT ALWAYS time::now();

DEFINE INDEX subscriptionTierName ON TABLE subscriptionTier
    FIELDS name UNIQUE;
DEFINE INDEX subscriptionTierLevel ON TABLE subscriptionTier
    FIELDS level UNIQUE;

CREATE subscriptionTier:basic SET
    name = "Basic",
    level = 1;

-- Seed the initial editable product catalog.
CREATE product SET
    type = "tokens",
    key = "token-package-1",
    version = 1,
    name = "1,024",
    price = 500,
    billing = { mode: "payment" },
    fulfillment = { tokens: 1024 };

CREATE product SET
    type = "tokens",
    key = "token-package-2",
    version = 1,
    name = "2,048",
    price = 1000,
    billing = { mode: "payment" },
    fulfillment = { tokens: 2048 };

CREATE product SET
    type = "tokens",
    key = "token-package-5",
    version = 1,
    name = "5,120",
    price = 2500,
    billing = { mode: "payment" },
    fulfillment = { tokens: 5120 };

CREATE product SET
    type = "tokens",
    key = "token-package-10",
    version = 1,
    name = "10,240",
    price = 5000,
    billing = { mode: "payment" },
    fulfillment = { tokens: 10240 };

CREATE product SET
    type = "membership",
    key = "membership-basic-monthly",
    version = 1,
    name = "Basic",
    price = 500,
    billing = { mode: "subscription", interval: "month" },
    fulfillment = { tier: subscriptionTier:basic };


-- ------------------------------
-- TABLE: checkout
-- ------------------------------
DEFINE TABLE checkout SCHEMAFULL;
DEFINE FIELD user ON checkout
    TYPE record<user>
    REFERENCE ON DELETE REJECT;
DEFINE FIELD provider ON checkout
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD provider.sessionId ON checkout
    TYPE option<string>;
DEFINE FIELD provider.subscriptionId ON checkout
    TYPE option<string>;
DEFINE FIELD mode ON checkout
    TYPE string ASSERT $value IN ["payment", "subscription"];
DEFINE FIELD items ON checkout
    TYPE array<object> ASSERT $value.len() > 0;
DEFINE FIELD items.*.name ON checkout
    TYPE string;
DEFINE FIELD items.*.price ON checkout
    TYPE int ASSERT $value >= 0;
DEFINE FIELD items.*.quantity ON checkout
    TYPE int ASSERT $value > 0;
DEFINE FIELD items.*.product ON checkout
    TYPE option<record<product>>;
DEFINE FIELD reservation ON checkout
    TYPE option<string> ASSERT $value = NONE OR $value = "membership";
DEFINE FIELD items.*.type ON checkout
    TYPE option<string>;
DEFINE FIELD items.*.fulfillment ON checkout
    TYPE option<object> FLEXIBLE;
DEFINE FIELD items.*.status ON checkout
    TYPE option<string> ASSERT $value = NONE OR $value IN ["pending", "fulfilled", "failed", "canceled"];
DEFINE FIELD items.*.subscription ON checkout
    TYPE option<object>;
DEFINE FIELD items.*.subscription.interval ON checkout
    TYPE string ASSERT $value IN ["week", "month", "year"];
DEFINE FIELD status ON checkout
    TYPE string ASSERT $value IN ["creating", "open", "complete", "expired", "failed"];
DEFINE FIELD total ON checkout
    COMPUTED math::sum(items.map(|$item| $item.price * $item.quantity));
DEFINE FIELD currency ON checkout
    TYPE string ASSERT $value = /^[a-z]{3}$/;
DEFINE FIELD expiresAt ON checkout
    TYPE option<datetime>;
DEFINE FIELD completedAt ON checkout
    TYPE option<datetime>;
DEFINE FIELD createdAt ON checkout
    TYPE datetime DEFAULT time::now();
DEFINE FIELD updatedAt ON checkout
    TYPE option<datetime>;
DEFINE FIELD adjustments ON checkout
    COMPUTED <~(paymentAdjustment FIELD target);
DEFINE FIELD history ON checkout
    COMPUTED <~(paymentHistory FIELD target);

DEFINE INDEX checkoutSessionId ON TABLE checkout
    FIELDS provider.sessionId UNIQUE;
DEFINE INDEX checkoutSubscriptionId ON TABLE checkout
    FIELDS provider.subscriptionId UNIQUE;
DEFINE INDEX checkoutReservation ON TABLE checkout
    FIELDS user, reservation UNIQUE;
DEFINE INDEX checkoutUserCreated ON TABLE checkout
    FIELDS user, createdAt;


-- ------------------------------
-- TABLE: paymentHistory
-- ------------------------------
DEFINE TABLE paymentHistory SCHEMAFULL;
DEFINE FIELD actor ON paymentHistory
    TYPE option<record<user>>
    REFERENCE ON DELETE UNSET;
DEFINE FIELD target ON paymentHistory
    TYPE record
    REFERENCE ON DELETE REJECT;
DEFINE FIELD order ON paymentHistory
    TYPE option<int> ASSERT $value = NONE OR $value >= 0;
DEFINE FIELD action ON paymentHistory
    TYPE string;
DEFINE FIELD details ON paymentHistory
    TYPE object FLEXIBLE DEFAULT {};
DEFINE FIELD time ON paymentHistory
    TYPE datetime DEFAULT ALWAYS time::now();

DEFINE INDEX paymentHistoryTime ON TABLE paymentHistory
    FIELDS time;
DEFINE INDEX paymentHistoryActor ON TABLE paymentHistory
    FIELDS actor;
DEFINE INDEX paymentHistoryTarget ON TABLE paymentHistory
    FIELDS target;

DEFINE EVENT checkoutStatusHistory ON checkout
    WHEN $event = "UPDATE" AND $before.status != $after.status
    THEN {
        LET $action = IF $after.status = "open" THEN "checkout.opened"
            ELSE IF $after.status = "complete" THEN "checkout.completed"
            ELSE IF $after.status = "expired" THEN "checkout.expired"
            ELSE IF $after.status = "failed" THEN "checkout.failed"
            ELSE NONE
        END;

        IF $action != NONE {
            CREATE paymentHistory SET
                actor = $after.user,
                target = $after.id,
                action = $action,
                details = {
                    from: $before.status,
                    to: $after.status
                };
        };
    };


-- ------------------------------
-- TABLE: paymentEvent
-- ------------------------------
DEFINE TABLE paymentEvent SCHEMAFULL;
DEFINE FIELD event ON paymentEvent
    TYPE object;
DEFINE FIELD event.id ON paymentEvent
    TYPE string;
DEFINE FIELD event.type ON paymentEvent
    TYPE string;
DEFINE FIELD event.time ON paymentEvent
    TYPE option<datetime>;
DEFINE FIELD checkout ON paymentEvent
    TYPE option<record<checkout>>
    REFERENCE ON DELETE REJECT;
DEFINE FIELD subscription ON paymentEvent
    TYPE option<record<subscription>>
    REFERENCE ON DELETE REJECT;
DEFINE FIELD invoice ON paymentEvent
    TYPE option<record<subscriptionInvoice>>
    REFERENCE ON DELETE REJECT;
DEFINE FIELD related ON paymentEvent
    TYPE option<object> FLEXIBLE;
DEFINE FIELD resource ON paymentEvent
    TYPE option<object> FLEXIBLE;
DEFINE FIELD receivedAt ON paymentEvent
    TYPE datetime DEFAULT ALWAYS time::now();

DEFINE INDEX paymentEventId ON TABLE paymentEvent
    FIELDS event.id UNIQUE;


-- ------------------------------
-- TABLE: paymentAdjustment
-- ------------------------------
DEFINE TABLE paymentAdjustment SCHEMAFULL;
DEFINE FIELD kind ON paymentAdjustment
    TYPE string ASSERT $value IN ["provider_adjustment", "voluntary_refund", "membership_cancellation"]
        AND ($value != "membership_cancellation" OR $this.cancelAtPeriodEnd != NONE) DEFAULT "provider_adjustment";
DEFINE FIELD target ON paymentAdjustment
    TYPE record ASSERT (
        ($this.kind IN ["provider_adjustment", "voluntary_refund"] AND record::tb($value) IN ["checkout", "subscriptionInvoice"])
        OR ($this.kind = "membership_cancellation" AND record::tb($value) = "subscription")
    )
    REFERENCE ON DELETE REJECT;
DEFINE FIELD refundInvoice ON paymentAdjustment
    TYPE option<record<subscriptionInvoice>> ASSERT $value = NONE OR (
        $this.kind = "membership_cancellation" AND record::exists($value) AND $value.subscription = $this.target
    )
    REFERENCE ON DELETE REJECT;
DEFINE FIELD events ON paymentAdjustment
    TYPE array<record<paymentEvent>> DEFAULT ALWAYS []
    REFERENCE ON DELETE REJECT;
DEFINE FIELD providerResourceId ON paymentAdjustment
    TYPE option<string> ASSERT $value = NONE OR $this.kind IN ["voluntary_refund", "membership_cancellation"];
DEFINE FIELD cancelAtPeriodEnd ON paymentAdjustment
    TYPE option<bool> ASSERT (
        ($this.kind = "membership_cancellation" AND $value != NONE AND ($value = true OR $this.refundInvoice != NONE))
        OR ($this.kind != "membership_cancellation" AND $value = NONE)
    );
DEFINE FIELD status ON paymentAdjustment
    TYPE string ASSERT (
        ($this.kind = "provider_adjustment"
            AND $value IN ["review", "debited", "resolved"]
            AND ($value != "debited" OR (
                $this.debitAppliedAt != NONE
                AND $this.resolution IN ["automatic_debit", "admin_debit"]
            ))
        )
        OR ($this.kind = "voluntary_refund" AND $value IN ["pending", "completed", "failed", "canceled", "review"])
        OR ($this.kind = "membership_cancellation" AND $value IN ["pending", "completed", "failed", "review"])
    ) DEFAULT "review";
DEFINE FIELD reason ON paymentAdjustment
    TYPE option<string> ASSERT $value = NONE OR (
        ($this.kind = "provider_adjustment" AND $value IN ["insufficient_balance", "partial_refund", "dispute"])
        OR ($this.kind = "voluntary_refund" AND $value IN ["insufficient_balance", "provider_conflict"])
    );
DEFINE FIELD resolution ON paymentAdjustment
    TYPE option<string> ASSERT $value = NONE OR (
        ($this.kind = "provider_adjustment" AND $value IN ["automatic_debit", "automatic_no_debit", "admin_debit", "admin_no_debit"])
        OR ($this.kind = "voluntary_refund" AND $value IN ["admin_provider_succeeded", "admin_provider_not_succeeded", "admin_no_action"])
        OR ($this.kind = "membership_cancellation" AND $value IN ["admin_provider_succeeded", "admin_no_action"])
    );
DEFINE FIELD resolvedBy ON paymentAdjustment
    TYPE option<record<user>>
    REFERENCE ON DELETE UNSET;
DEFINE FIELD resolvedAt ON paymentAdjustment
    TYPE option<datetime>;
DEFINE FIELD debitAppliedAt ON paymentAdjustment
    TYPE option<datetime> ASSERT $value = NONE OR $this.kind IN ["provider_adjustment", "voluntary_refund"];
DEFINE FIELD createdAt ON paymentAdjustment
    TYPE datetime DEFAULT time::now();
DEFINE FIELD updatedAt ON paymentAdjustment
    TYPE option<datetime>;
DEFINE FIELD history ON paymentAdjustment
    COMPUTED <~(paymentHistory FIELD target);

DEFINE INDEX paymentAdjustmentTargetKind ON TABLE paymentAdjustment
    FIELDS target, kind UNIQUE;

DEFINE FUNCTION fn::apply_payment_adjustment_debit($adjustment: record<paymentAdjustment>, $tokens: int, $actor: option<record<user>>) -> object {
    IF !record::exists($adjustment) OR $adjustment.kind != "provider_adjustment" {
        fn::http(404, "Payment adjustment not found.");
    };
    IF $adjustment.debitAppliedAt != NONE {
        RETURN { status: "already_debited" };
    };
    IF $tokens <= 0 {
        fn::http(409, "There are no credited tokens to debit.");
    };
    IF !record::exists($adjustment.target) {
        fn::http(404, "Payment adjustment target not found.");
    };
    IF $actor != NONE {
        IF !record::exists($actor) OR !($actor.roles CONTAINS "admin") {
            fn::http(403, "Administrator access is required.");
        };
    };

    LET $owner = IF record::tb($adjustment.target) = "checkout"
        THEN $adjustment.target.user
        ELSE $adjustment.target.subscription.checkout.user
    END;

    IF $owner = NONE OR !record::exists($owner) {
        fn::http(404, "Payment adjustment owner not found.");
    };
    IF $owner.tokens < $tokens {
        RETURN { status: "insufficient_balance" };
    };

    LET $walletTokensBefore = $owner.tokens;
    LET $resolution = IF $actor = NONE THEN "automatic_debit" ELSE "admin_debit" END;

    UPDATE $owner SET
        tokens -= $tokens;

    UPDATE $adjustment SET
        status = "debited",
        resolution = $resolution,
        resolvedBy = $actor,
        resolvedAt = time::now(),
        debitAppliedAt = time::now(),
        updatedAt = time::now();

    CREATE ONLY paymentHistory SET
        actor = $actor,
        target = $adjustment,
        action = "payment.adjustment.debited",
        details = {
            resolution: $resolution,
            tokens: $tokens,
            walletTokens: $walletTokensBefore - $tokens
        };

    RETURN { status: "debited" };
};


-- ------------------------------
-- TABLE: subscription
-- ------------------------------
DEFINE TABLE subscription SCHEMAFULL;
DEFINE FIELD checkout ON subscription
    TYPE record<checkout>
    REFERENCE ON DELETE REJECT;
DEFINE FIELD status ON subscription
    TYPE string ASSERT $value IN ["pending", "active", "overdue", "canceled"] DEFAULT "pending";
DEFINE FIELD startsAt ON subscription
    TYPE option<datetime>;
DEFINE FIELD expiresAt ON subscription
    TYPE option<datetime>;
DEFINE FIELD cancelAtExpiry ON subscription
    TYPE bool DEFAULT false;
DEFINE FIELD canceledAt ON subscription
    TYPE option<datetime>;
DEFINE FIELD createdAt ON subscription
    TYPE datetime DEFAULT time::now();
DEFINE FIELD updatedAt ON subscription
    TYPE option<datetime>;
DEFINE FIELD invoices ON subscription
    COMPUTED <~(subscriptionInvoice FIELD subscription);
DEFINE FIELD adjustments ON subscription
    COMPUTED <~(paymentAdjustment FIELD target);

DEFINE INDEX subscriptionCheckout ON TABLE subscription
    FIELDS checkout UNIQUE;
DEFINE INDEX subscriptionStatusPeriod ON TABLE subscription
    FIELDS status, expiresAt;


-- ------------------------------
-- TABLE: subscriptionInvoice
-- ------------------------------
DEFINE TABLE subscriptionInvoice SCHEMAFULL;
DEFINE FIELD subscription ON subscriptionInvoice
    TYPE record<subscription>
    REFERENCE ON DELETE REJECT;
DEFINE FIELD provider ON subscriptionInvoice
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD provider.invoiceId ON subscriptionInvoice
    TYPE string;
DEFINE FIELD status ON subscriptionInvoice
    TYPE string ASSERT $value IN ["pending", "paid", "failed", "void"] DEFAULT "pending";
DEFINE FIELD amount ON subscriptionInvoice
    TYPE int ASSERT $value >= 0;
DEFINE FIELD currency ON subscriptionInvoice
    TYPE string ASSERT $value = /^[a-z]{3}$/;
DEFINE FIELD periodStart ON subscriptionInvoice
    TYPE option<datetime>;
DEFINE FIELD periodEnd ON subscriptionInvoice
    TYPE option<datetime>;
DEFINE FIELD paidAt ON subscriptionInvoice
    TYPE option<datetime>;
DEFINE FIELD createdAt ON subscriptionInvoice
    TYPE datetime DEFAULT time::now();
DEFINE FIELD updatedAt ON subscriptionInvoice
    TYPE option<datetime>;
DEFINE FIELD benefits ON subscriptionInvoice
    COMPUTED <~(subscriptionBenefit FIELD invoice);
DEFINE FIELD adjustments ON subscriptionInvoice
    COMPUTED <~(paymentAdjustment FIELD target);
DEFINE FIELD cancellations ON subscriptionInvoice
    COMPUTED <~(paymentAdjustment FIELD refundInvoice);

DEFINE INDEX subscriptionInvoiceSubscriptionProviderId ON TABLE subscriptionInvoice
    FIELDS subscription, provider.invoiceId UNIQUE;
DEFINE INDEX subscriptionInvoiceSubscriptionPeriod ON TABLE subscriptionInvoice
    FIELDS subscription, periodStart;


-- ------------------------------
-- TABLE: subscriptionBenefit
-- ------------------------------
DEFINE TABLE subscriptionBenefit SCHEMAFULL;
DEFINE FIELD invoice ON subscriptionBenefit
    TYPE record<subscriptionInvoice>
    REFERENCE ON DELETE REJECT;
DEFINE FIELD type ON subscriptionBenefit
    TYPE string;
DEFINE FIELD status ON subscriptionBenefit
    TYPE string ASSERT $value IN ["pending", "applied", "skipped", "failed"] DEFAULT "pending";
DEFINE FIELD details ON subscriptionBenefit
    TYPE object FLEXIBLE DEFAULT {};
DEFINE FIELD createdAt ON subscriptionBenefit
    TYPE datetime DEFAULT time::now();
DEFINE FIELD updatedAt ON subscriptionBenefit
    TYPE option<datetime>;

DEFINE INDEX subscriptionBenefitInvoiceType ON TABLE subscriptionBenefit
    FIELDS invoice, type UNIQUE;


-- ------------------------------
-- FUNCTIONS: payment adjustments
-- ------------------------------
DEFINE FUNCTION fn::reserve_voluntary_refund($target: record, $actor: record<user>, $creditedTokens: int, $details: object) -> object {
    IF !record::exists($target) {
        fn::http(404, "Refund target not found.");
    };
    IF record::tb($target) NOT IN ["checkout", "subscriptionInvoice"] {
        fn::http(404, "Refund target not found.");
    };
    IF !record::exists($actor) {
        fn::http(404, "Refund actor not found.");
    };
    IF $creditedTokens < 0 {
        fn::http(500, "Credited token amount cannot be negative.");
    };

    LET $owner = IF record::tb($target) = "checkout"
        THEN $target.user
        ELSE $target.subscription.checkout.user
    END;
    IF $owner = NONE OR !record::exists($owner) {
        fn::http(404, "Refund owner not found.");
    };
    IF $owner.tokens < $creditedTokens {
        fn::http(409, "The wallet cannot cover the full credited token amount.");
    };
    IF $creditedTokens > 0 {
        UPDATE $owner SET tokens -= $creditedTokens;
    };

    LET $operation = (
        CREATE ONLY paymentAdjustment SET
            kind = "voluntary_refund",
            target = $target,
            events = [],
            status = "pending",
            debitAppliedAt = IF $creditedTokens > 0 THEN time::now() ELSE NONE END
    );

    CREATE ONLY paymentHistory SET
        actor = $actor,
        target = $operation.id,
        action = "payment.refund.reserved",
        details = $details;

    RETURN { id: $operation.id };
};

DEFINE FUNCTION fn::record_provider_adjustment_event($target: record, $paymentEvent: record<paymentEvent>, $reason: string) -> object {
    IF !record::exists($target) OR record::tb($target) NOT IN ["checkout", "subscriptionInvoice"] {
        fn::http(404, "Payment adjustment target not found.");
    };
    IF !record::exists($paymentEvent) {
        fn::http(404, "Payment event not found.");
    };
    IF $reason NOT IN ["partial_refund", "dispute"] {
        fn::http(500, "Unsupported provider adjustment reason.");
    };

    LET $existing = (
        SELECT id, events, debitAppliedAt
        FROM ONLY paymentAdjustment
        WHERE target = $target
        AND kind = "provider_adjustment"
        LIMIT 1
    );
    LET $duplicateEvidence = IF $existing = NONE THEN false ELSE
        array::any($existing.events, |$linkedEvent| $linkedEvent = $paymentEvent)
    END;
    LET $debitAlreadyApplied = IF $existing = NONE THEN false ELSE
        $existing.debitAppliedAt != NONE
    END;

    LET $adjustment = IF $existing = NONE THEN (
        CREATE ONLY paymentAdjustment SET
            kind = "provider_adjustment",
            target = $target,
            events = [$paymentEvent],
            status = "review",
            reason = $reason
    ) ELSE (
        UPDATE ONLY $existing.id SET
            events = array::union($existing.events, [$paymentEvent])
    ) END;

    IF $existing != NONE AND $duplicateEvidence = false {
        UPDATE $adjustment.id SET updatedAt = time::now();
    };

    RETURN {
        id: $adjustment.id,
        duplicateEvidence: $duplicateEvidence,
        debitAlreadyApplied: $debitAlreadyApplied,
        existingDebitAppliedAt: IF $existing = NONE THEN NONE ELSE $existing.debitAppliedAt END
    };
};

DEFINE FUNCTION fn::credited_stipend_tokens($invoice: record<subscriptionInvoice>) -> int {
    IF !record::exists($invoice) {
        fn::http(404, "Subscription invoice not found.");
    };

    LET $benefit = (
        SELECT status, details
        FROM ONLY subscriptionBenefit
        WHERE invoice = $invoice
        AND type = "token_stipend"
        LIMIT 1
    );
    IF $benefit = NONE OR $benefit.status != "applied" {
        RETURN 0;
    };

    LET $tokens = $benefit.details.tokens;
    IF !type::is_number($tokens) {
        fn::http(500, "The applied membership stipend has an invalid token amount.");
    };
    IF $tokens != math::floor($tokens) OR $tokens < 0 {
        fn::http(500, "The applied membership stipend has an invalid token amount.");
    };

    RETURN <int>$tokens;
};

-- ------------------------------
-- FUNCTIONS: payment capability guards
-- ------------------------------
DEFINE FUNCTION fn::assert_payment_capabilities_can_be_disabled($settings: record<appSettings>, $tokens: bool, $subscriptions: bool) -> bool {
    IF !record::exists($settings) {
        fn::http(404, "Application settings not found.");
    };

    IF $settings.tokens.enabled AND !$tokens {
        LET $outstandingTokenCheckout = (
            SELECT VALUE id
            FROM ONLY checkout
            WHERE mode = "payment"
            AND (
                (status IN ["creating", "open"] AND array::any(items, |$item| $item.type = "tokens"))
                OR (status = "complete" AND array::any(items, |$item| $item.type = "tokens" AND $item.status = "pending"))
            )
            LIMIT 1
        );
        IF $outstandingTokenCheckout != NONE {
            fn::http(409, "Resolve outstanding token checkouts and pending paid token credits before disabling token use.");
        };
    };

    IF $settings.payments.subscriptions.enabled AND !$subscriptions {
        LET $membershipCheckout = (
            SELECT VALUE id
            FROM ONLY checkout
            WHERE mode = "subscription"
            AND (
                (reservation = "membership" AND status IN ["creating", "open"])
                OR (status = "complete" AND id NOT IN (SELECT VALUE checkout FROM subscription))
            )
            LIMIT 1
        );
        LET $subscription = (
            SELECT VALUE id
            FROM ONLY subscription
            WHERE status IN ["pending", "active", "overdue"]
            LIMIT 1
        );

        IF $membershipCheckout != NONE OR $subscription != NONE {
            fn::http(409, "Subscriptions cannot be disabled while membership checkouts or memberships remain outstanding.");
        };
    };

    RETURN true;
};