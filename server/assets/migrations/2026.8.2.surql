BEGIN TRANSACTION;

-- Protect in-flight token checkouts and pending paid credits without blocking on wallet balances.
DEFINE FUNCTION OVERWRITE fn::assert_payment_capabilities_can_be_disabled($settings: record<appSettings>, $tokens: bool, $subscriptions: bool) -> bool {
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

-- thread images need to be included in ancestors and thread chains
DEFINE FUNCTION OVERWRITE fn::thread_ancestors($threadId: record<thread>, $remaining: int) -> array<object> {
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

DEFINE FUNCTION OVERWRITE fn::thread_chain($parent: record<thread>, $remaining: int) -> array<object> {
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

DEFINE FUNCTION OVERWRITE fn::thread_replies($directReplies: array<object>, $remaining: int) -> array<object> {
    IF $directReplies.len() = 0 {
        RETURN [];
    };
    LET $firstReply = $directReplies.first();
    LET $chain = fn::thread_chain($firstReply.id, $remaining);
    LET $firstReply = object::extend($firstReply, { chain: $chain });
    LET $tail = fn::thread_replies($directReplies.slice(1, $directReplies.len()), $remaining);
    RETURN [$firstReply].concat($tail);
};

-- Lock uploads to one target at creation; profile photos are the first supported use.
DEFINE FIELD OVERWRITE category ON media
    TYPE string ASSERT $value IN ["image", "audio"] AND ($value = "image" OR $this.linked = NONE);
DEFINE FIELD OVERWRITE linked ON media
    TYPE option<record> READONLY;

DEFINE FIELD OVERWRITE photo ON user
    TYPE option<record<media>>
    ASSERT $value = NONE OR (record::exists($value) AND $value.linked = $this.id)
    REFERENCE ON DELETE UNSET;
DEFINE FIELD OVERWRITE photo ON topic
    TYPE option<record<media>>
    ASSERT $value = NONE OR (record::exists($value) AND $value.linked = $this.id)
    REFERENCE ON DELETE UNSET;

DEFINE FIELD OVERWRITE images ON post
    TYPE array<record<media>> DEFAULT ALWAYS []
    ASSERT $value.all(|$image| $image.category = "image" AND $image.linked = NONE);
DEFINE FIELD OVERWRITE images ON draft
    TYPE array<record<media>> DEFAULT ALWAYS []
    ASSERT $value.all(|$image| $image.category = "image" AND $image.linked = NONE);
DEFINE FIELD OVERWRITE images ON thread
    TYPE array<record<media>> DEFAULT ALWAYS []
    ASSERT $value.all(|$image| $image.category = "image" AND $image.linked = NONE);
DEFINE FIELD OVERWRITE images ON gallery
    TYPE array<record<media>> DEFAULT ALWAYS []
    ASSERT $value.all(|$image| $image.category = "image" AND $image.linked = NONE);

-- Add optional Hot decay without changing existing rankings or Topics activity.
DEFINE FIELD OVERWRITE feeds.hot.window ON appSettings
    TYPE option<int> ASSERT $value = NONE OR ($value >= 1 AND $value <= 720);
DEFINE FUNCTION OVERWRITE fn::sort_hot($score: number, $created_at: datetime, $as_of: datetime, $window: option<int>) -> number {
    LET $age_seconds = time::unix($as_of) - time::unix($created_at);
    LET $age_factor = IF $window = NONE {
        math::max([1, $age_seconds / 3600])
    } ELSE {
        1 + math::max([0, <float>$age_seconds / 3600]) / <float>$window
    };
    RETURN <float>$score / math::pow($age_factor, 2);
};
DEFINE FIELD OVERWRITE hot ON discover
    COMPUTED fn::sort_hot(score, time, time::now(), appSettings:default.feeds.hot.window);

-- Add alerts that are removed when their subscriber or target is deleted.
DEFINE TABLE OVERWRITE alert SCHEMAFULL;
DEFINE FIELD OVERWRITE user ON alert
    TYPE record<user>
    REFERENCE ON DELETE CASCADE;
DEFINE FIELD OVERWRITE target ON alert
    TYPE record<user|topic|publication>
    REFERENCE ON DELETE CASCADE;
DEFINE INDEX OVERWRITE userAlert ON TABLE alert
    FIELDS user, target UNIQUE;

-- Enable the editorial homepage for sites already in publication mode.
DEFINE FIELD IF NOT EXISTS publications.home ON appSettings
    TYPE bool DEFAULT ALWAYS false;
UPDATE appSettings SET publications.home = publications.enabled
WHERE publications.home = NONE;

-- Preserve Classic Feed for sites already in publication mode.
DEFINE FIELD IF NOT EXISTS publications.feed ON appSettings
    TYPE bool DEFAULT ALWAYS false;
UPDATE appSettings SET publications.feed = publications.enabled
WHERE publications.feed = NONE;

-- Keep contributor additions enabled for sites already in publication mode.
DEFINE FIELD IF NOT EXISTS publications.contributors ON appSettings
    TYPE bool DEFAULT ALWAYS false;
UPDATE appSettings SET publications.contributors = publications.enabled
WHERE publications.contributors = NONE;

-- Allow an explicit post preview image without selecting one for existing posts or drafts.
DEFINE FIELD OVERWRITE previewImage ON post
    TYPE option<record<media>>
    ASSERT $value = NONE OR (
        $this.images CONTAINS $value AND record::exists($value) AND $value.category = "image"
    )
    REFERENCE ON DELETE UNSET;
DEFINE FIELD OVERWRITE previewImage ON draft
    TYPE option<record<media>>
    ASSERT $value = NONE OR (
        $this.type = "post" AND $this.images CONTAINS $value
        AND record::exists($value) AND $value.category = "image"
    )
    REFERENCE ON DELETE UNSET;

-- Preserve the visible newsletter prompt unless an administrator has hidden it.
DEFINE FIELD IF NOT EXISTS prompt ON publication
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS prompt.visible ON publication
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD IF NOT EXISTS prompt.heading ON publication
    TYPE option<string> ASSERT $value = NONE OR $value.len() <= 128;
DEFINE FIELD IF NOT EXISTS prompt.message ON publication
    TYPE option<string> ASSERT $value = NONE OR $value.len() <= 512;
UPDATE publication SET prompt.visible = true
WHERE prompt.visible = NONE;

-- Keep username changes enabled with a 30-day cooldown and default sessions to seven days.
DEFINE FIELD OVERWRITE admin.accounts ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD OVERWRITE admin.accounts.usernameChanges ON appSettings
    TYPE bool DEFAULT ALWAYS true;
DEFINE FIELD OVERWRITE admin.accounts.changeCooldown ON appSettings
    TYPE duration DEFAULT ALWAYS 30d
    ASSERT $value >= 0s AND $value <= 1y;
DEFINE FIELD OVERWRITE admin.accounts.sessionDuration ON appSettings
    TYPE duration DEFAULT ALWAYS 7d
    ASSERT $value >= 1d AND $value <= 30d;
UPDATE appSettings SET admin.accounts = { usernameChanges: true, changeCooldown: 30d, sessionDuration: 7d }
WHERE admin.accounts = NONE;
UPDATE appSettings SET admin.accounts.changeCooldown = 30d
WHERE admin.accounts.changeCooldown = NONE;

-- Record the 2026.8.2 migration version.
UPSERT migration SET version = '2026.8.2', time = time::now()
WHERE version = '2026.8.2';
COMMIT;
