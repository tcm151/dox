BEGIN TRANSACTION;

-- Remove the fallback so media records must store the actual charged token amount.
DEFINE FIELD OVERWRITE tokens ON media
    TYPE number;

-- Persist provider checkout sessions with line-item snapshots and a computed total; checkout IDs are idempotency keys.
DEFINE TABLE IF NOT EXISTS checkout SCHEMAFULL;
DEFINE FIELD IF NOT EXISTS user ON checkout
    TYPE record<user>;
DEFINE FIELD IF NOT EXISTS provider ON checkout
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS provider.sessionId ON checkout
    TYPE option<string>;
DEFINE FIELD IF NOT EXISTS provider.subscriptionId ON checkout
    TYPE option<string>;
DEFINE FIELD IF NOT EXISTS mode ON checkout
    TYPE string ASSERT $value IN ["payment", "subscription"];
DEFINE FIELD IF NOT EXISTS items ON checkout
    TYPE array<object> ASSERT $value.len() > 0;
DEFINE FIELD IF NOT EXISTS items.*.name ON checkout
    TYPE string;
DEFINE FIELD IF NOT EXISTS items.*.price ON checkout
    TYPE int ASSERT $value >= 0;
DEFINE FIELD IF NOT EXISTS items.*.quantity ON checkout
    TYPE int ASSERT $value > 0;
DEFINE FIELD IF NOT EXISTS items.*.subscription ON checkout
    TYPE option<object>;
DEFINE FIELD IF NOT EXISTS items.*.subscription.interval ON checkout
    TYPE string ASSERT $value IN ["week", "month", "year"];
DEFINE FIELD IF NOT EXISTS status ON checkout
    TYPE string ASSERT $value IN ["creating", "open", "complete", "expired", "failed"];
DEFINE FIELD OVERWRITE total ON checkout
    COMPUTED math::sum(items.map(|$item| $item.price * $item.quantity));
DEFINE FIELD IF NOT EXISTS currency ON checkout
    TYPE string ASSERT $value = /^[a-z]{3}$/;
DEFINE FIELD IF NOT EXISTS expiresAt ON checkout
    TYPE option<datetime>;
DEFINE FIELD IF NOT EXISTS completedAt ON checkout
    TYPE option<datetime>;
DEFINE FIELD IF NOT EXISTS createdAt ON checkout
    TYPE datetime DEFAULT time::now();
DEFINE FIELD IF NOT EXISTS updatedAt ON checkout
    TYPE option<datetime>;
DEFINE INDEX IF NOT EXISTS checkoutUserCreated ON TABLE checkout
    FIELDS user, createdAt;

-- Keep product catalog details and fulfillment rules in versioned records.
DEFINE TABLE IF NOT EXISTS product SCHEMAFULL;
DEFINE FIELD IF NOT EXISTS type ON product
    TYPE string;
DEFINE FIELD IF NOT EXISTS status ON product
    TYPE string ASSERT $value IN ["draft", "active", "archived"] DEFAULT "draft";
DEFINE FIELD IF NOT EXISTS key ON product
    TYPE string;
DEFINE FIELD IF NOT EXISTS version ON product
    TYPE int ASSERT $value > 0;
DEFINE FIELD IF NOT EXISTS name ON product
    TYPE string;
DEFINE FIELD IF NOT EXISTS price ON product
    TYPE int ASSERT $value >= 0;
DEFINE FIELD IF NOT EXISTS billing ON product
    TYPE object;
DEFINE FIELD IF NOT EXISTS billing.mode ON product
    TYPE string ASSERT $value IN ["payment", "subscription"];
DEFINE FIELD IF NOT EXISTS billing.interval ON product
    TYPE option<string> ASSERT $value = NONE OR $value IN ["week", "month", "year"];
DEFINE FIELD IF NOT EXISTS fulfillment ON product
    TYPE object FLEXIBLE;
DEFINE FIELD IF NOT EXISTS createdAt ON product
    TYPE datetime DEFAULT ALWAYS time::now();

DEFINE INDEX IF NOT EXISTS productVersion ON TABLE product
    FIELDS key, version UNIQUE;

-- Seed editable defaults only when the corresponding product does not already exist.
LET $tokenPackage1 = (SELECT VALUE id FROM ONLY product WHERE key = "token-package-1" AND version = 1 LIMIT 1);
IF $tokenPackage1 = NONE {
    CREATE product SET
        type = "tokens",
        key = "token-package-1",
        version = 1,
        name = "1,024 tokens",
        price = 500,
        billing = { mode: "payment" },
        fulfillment = { tokens: 1024 };
};
LET $tokenPackage2 = (SELECT VALUE id FROM ONLY product WHERE key = "token-package-2" AND version = 1 LIMIT 1);
IF $tokenPackage2 = NONE {
    CREATE product SET
        type = "tokens",
        key = "token-package-2",
        version = 1,
        name = "2,048 tokens",
        price = 1000,
        billing = { mode: "payment" },
        fulfillment = { tokens: 2048 };
};
LET $tokenPackage5 = (SELECT VALUE id FROM ONLY product WHERE key = "token-package-5" AND version = 1 LIMIT 1);
IF $tokenPackage5 = NONE {
    CREATE product SET
        type = "tokens",
        key = "token-package-5",
        version = 1,
        name = "5,120 tokens",
        price = 2500,
        billing = { mode: "payment" },
        fulfillment = { tokens: 5120 };
};
LET $tokenPackage10 = (SELECT VALUE id FROM ONLY product WHERE key = "token-package-10" AND version = 1 LIMIT 1);
IF $tokenPackage10 = NONE {
    CREATE product SET
        type = "tokens",
        key = "token-package-10",
        version = 1,
        name = "10,240 tokens",
        price = 5000,
        billing = { mode: "payment" },
        fulfillment = { tokens: 10240 };
};
LET $communityMembership = (SELECT VALUE id FROM ONLY product WHERE key = "community-membership" AND version = 1 LIMIT 1);
IF $communityMembership = NONE {
    CREATE product SET
        type = "membership",
        key = "community-membership",
        version = 1,
        name = "Community Membership",
        price = 500,
        billing = { mode: "subscription", interval: "month" },
        fulfillment = { tier: "member" };
};

-- Preserve product identity and fulfillment terms on each checkout line.
DEFINE FIELD IF NOT EXISTS items.*.product ON checkout
    TYPE option<record<product>>;
-- Enforce one active membership Checkout per user and offer within the installation.
DEFINE FIELD IF NOT EXISTS reservation ON checkout
    TYPE option<record<product>>;
DEFINE FIELD IF NOT EXISTS items.*.type ON checkout
    TYPE option<string>;
DEFINE FIELD IF NOT EXISTS items.*.fulfillment ON checkout
    TYPE option<object> FLEXIBLE;
DEFINE FIELD IF NOT EXISTS items.*.status ON checkout
    TYPE option<string> ASSERT $value = NONE OR $value IN ["pending", "fulfilled", "failed", "canceled"];
DEFINE INDEX IF NOT EXISTS checkoutSessionId ON TABLE checkout
    FIELDS provider.sessionId UNIQUE;
DEFINE INDEX IF NOT EXISTS checkoutSubscriptionId ON TABLE checkout
    FIELDS provider.subscriptionId UNIQUE;
DEFINE INDEX IF NOT EXISTS checkoutReservation ON TABLE checkout
    FIELDS user, reservation UNIQUE;

-- Keep an audit trail of payment and fulfillment actions without duplicating checkout data.
DEFINE TABLE IF NOT EXISTS paymentHistory SCHEMAFULL;
DEFINE FIELD IF NOT EXISTS actor ON paymentHistory
    TYPE option<record<user>>;
DEFINE FIELD IF NOT EXISTS target ON paymentHistory
    TYPE record;
DEFINE FIELD IF NOT EXISTS order ON paymentHistory
    TYPE option<int> ASSERT $value = NONE OR $value >= 0;
DEFINE FIELD IF NOT EXISTS action ON paymentHistory
    TYPE string;
DEFINE FIELD IF NOT EXISTS details ON paymentHistory
    TYPE object FLEXIBLE DEFAULT {};
DEFINE FIELD IF NOT EXISTS time ON paymentHistory
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE INDEX IF NOT EXISTS paymentHistoryTime ON TABLE paymentHistory
    FIELDS time;
DEFINE INDEX IF NOT EXISTS paymentHistoryActor ON TABLE paymentHistory
    FIELDS actor;
DEFINE INDEX IF NOT EXISTS paymentHistoryTarget ON TABLE paymentHistory
    FIELDS target;

-- Log checkout status transitions in the same transaction as the state change.
DEFINE EVENT IF NOT EXISTS checkoutStatusHistory ON checkout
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

-- Deduplicate verified webhook deliveries by provider event ID within the installation.
DEFINE TABLE IF NOT EXISTS paymentEvent SCHEMAFULL;
-- Keep a common event envelope and allow provider-specific related-object details.
DEFINE FIELD IF NOT EXISTS event ON paymentEvent
    TYPE object;
DEFINE FIELD IF NOT EXISTS event.id ON paymentEvent
    TYPE string;
DEFINE FIELD IF NOT EXISTS event.type ON paymentEvent
    TYPE string;
DEFINE FIELD IF NOT EXISTS event.time ON paymentEvent
    TYPE option<datetime>;
DEFINE FIELD IF NOT EXISTS checkout ON paymentEvent
    TYPE option<record<checkout>>;
DEFINE FIELD IF NOT EXISTS related ON paymentEvent
    TYPE option<object> FLEXIBLE;
-- Store normalized resource snapshots for event-specific payment lifecycle details.
DEFINE FIELD IF NOT EXISTS resource ON paymentEvent
    TYPE option<object> FLEXIBLE;
DEFINE FIELD IF NOT EXISTS receivedAt ON paymentEvent
    TYPE datetime DEFAULT ALWAYS time::now();
DEFINE INDEX IF NOT EXISTS paymentEventId ON TABLE paymentEvent
    FIELDS event.id UNIQUE;

-- Persist provider reversal review and debit state separately from immutable webhook events.
DEFINE TABLE IF NOT EXISTS paymentAdjustment SCHEMAFULL;
DEFINE FIELD OVERWRITE kind ON paymentAdjustment
    TYPE string ASSERT $value IN ["provider_adjustment", "voluntary_refund", "membership_cancellation"]
        AND ($value != "membership_cancellation" OR $this.cancelAtPeriodEnd != NONE) DEFAULT "provider_adjustment";
DEFINE FIELD OVERWRITE target ON paymentAdjustment
    TYPE record ASSERT (
        ($this.kind IN ["provider_adjustment", "voluntary_refund"] AND record::tb($value) IN ["checkout", "subscriptionInvoice"])
        OR ($this.kind = "membership_cancellation" AND record::tb($value) = "subscription")
    );
DEFINE FIELD IF NOT EXISTS events ON paymentAdjustment
    TYPE array<record<paymentEvent>> DEFAULT ALWAYS [];
DEFINE FIELD OVERWRITE providerResourceId ON paymentAdjustment
    TYPE option<string> ASSERT $value = NONE OR $this.kind IN ["voluntary_refund", "membership_cancellation"];
DEFINE FIELD OVERWRITE cancelAtPeriodEnd ON paymentAdjustment
    TYPE option<bool> ASSERT (
        ($this.kind = "membership_cancellation" AND $value != NONE)
        OR ($this.kind != "membership_cancellation" AND $value = NONE)
    );
DEFINE FIELD OVERWRITE status ON paymentAdjustment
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
DEFINE FIELD OVERWRITE reason ON paymentAdjustment
    TYPE option<string> ASSERT $value = NONE OR (
        ($this.kind = "provider_adjustment" AND $value IN ["insufficient_balance", "partial_refund", "dispute"])
        OR ($this.kind = "voluntary_refund" AND $value IN ["insufficient_balance", "provider_conflict"])
    );
DEFINE FIELD OVERWRITE resolution ON paymentAdjustment
    TYPE option<string> ASSERT $value = NONE OR (
        ($this.kind = "provider_adjustment" AND $value IN ["automatic_debit", "automatic_no_debit", "admin_debit", "admin_no_debit"])
        OR ($this.kind = "voluntary_refund" AND $value IN ["admin_provider_succeeded", "admin_provider_not_succeeded", "admin_no_action"])
        OR ($this.kind = "membership_cancellation" AND $value IN ["admin_provider_succeeded", "admin_no_action"])
    );
DEFINE FIELD IF NOT EXISTS resolvedBy ON paymentAdjustment
    TYPE option<record<user>>;
DEFINE FIELD IF NOT EXISTS resolvedAt ON paymentAdjustment
    TYPE option<datetime>;
DEFINE FIELD OVERWRITE debitAppliedAt ON paymentAdjustment
    TYPE option<datetime> ASSERT $value = NONE OR $this.kind IN ["provider_adjustment", "voluntary_refund"];
DEFINE FIELD IF NOT EXISTS createdAt ON paymentAdjustment
    TYPE datetime DEFAULT time::now();
DEFINE FIELD IF NOT EXISTS updatedAt ON paymentAdjustment
    TYPE option<datetime>;
DEFINE INDEX IF NOT EXISTS paymentAdjustmentTargetKind ON TABLE paymentAdjustment
    FIELDS target, kind UNIQUE;

DEFINE FUNCTION OVERWRITE fn::apply_payment_adjustment_debit(
    $adjustment: record<paymentAdjustment>,
    $tokens: int,
    $actor: option<record<user>>
) -> object {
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
    UPDATE $owner SET tokens -= $tokens;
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

-- Persist subscription lifecycle state independently from Checkout and provider event snapshots.
DEFINE TABLE IF NOT EXISTS subscription SCHEMAFULL;
DEFINE FIELD IF NOT EXISTS checkout ON subscription
    TYPE record<checkout>;
DEFINE FIELD IF NOT EXISTS status ON subscription
    TYPE string ASSERT $value IN ["pending", "active", "overdue", "canceled"] DEFAULT "pending";
DEFINE FIELD IF NOT EXISTS startsAt ON subscription
    TYPE option<datetime>;
DEFINE FIELD IF NOT EXISTS expiresAt ON subscription
    TYPE option<datetime>;
DEFINE FIELD IF NOT EXISTS cancelAtExpiry ON subscription
    TYPE bool DEFAULT false;
DEFINE FIELD IF NOT EXISTS canceledAt ON subscription
    TYPE option<datetime>;
DEFINE FIELD IF NOT EXISTS createdAt ON subscription
    TYPE datetime DEFAULT time::now();
DEFINE FIELD IF NOT EXISTS updatedAt ON subscription
    TYPE option<datetime>;
DEFINE INDEX IF NOT EXISTS subscriptionCheckout ON TABLE subscription
    FIELDS checkout UNIQUE;
DEFINE INDEX IF NOT EXISTS subscriptionStatusPeriod ON TABLE subscription
    FIELDS status, expiresAt;

-- Store each provider invoice once, independently from its subscription benefits.
DEFINE TABLE IF NOT EXISTS subscriptionInvoice SCHEMAFULL;
DEFINE FIELD IF NOT EXISTS subscription ON subscriptionInvoice
    TYPE record<subscription>;
DEFINE FIELD IF NOT EXISTS provider ON subscriptionInvoice
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS provider.invoiceId ON subscriptionInvoice
    TYPE string;
DEFINE FIELD IF NOT EXISTS status ON subscriptionInvoice
    TYPE string ASSERT $value IN ["pending", "paid", "failed", "void"] DEFAULT "pending";
DEFINE FIELD IF NOT EXISTS amount ON subscriptionInvoice
    TYPE int ASSERT $value >= 0;
DEFINE FIELD IF NOT EXISTS currency ON subscriptionInvoice
    TYPE string ASSERT $value = /^[a-z]{3}$/;
DEFINE FIELD IF NOT EXISTS periodStart ON subscriptionInvoice
    TYPE option<datetime>;
DEFINE FIELD IF NOT EXISTS periodEnd ON subscriptionInvoice
    TYPE option<datetime>;
DEFINE FIELD IF NOT EXISTS paidAt ON subscriptionInvoice
    TYPE option<datetime>;
DEFINE FIELD IF NOT EXISTS createdAt ON subscriptionInvoice
    TYPE datetime DEFAULT time::now();
DEFINE FIELD IF NOT EXISTS updatedAt ON subscriptionInvoice
    TYPE option<datetime>;
DEFINE INDEX IF NOT EXISTS subscriptionInvoiceSubscriptionProviderId ON TABLE subscriptionInvoice
    FIELDS subscription, provider.invoiceId UNIQUE;
DEFINE INDEX IF NOT EXISTS subscriptionInvoiceSubscriptionPeriod ON TABLE subscriptionInvoice
    FIELDS subscription, periodStart;

-- Track each invoice benefit separately from generic subscription billing state.
DEFINE TABLE IF NOT EXISTS subscriptionBenefit SCHEMAFULL;
DEFINE FIELD IF NOT EXISTS invoice ON subscriptionBenefit
    TYPE record<subscriptionInvoice>;
DEFINE FIELD IF NOT EXISTS type ON subscriptionBenefit
    TYPE string;
DEFINE FIELD IF NOT EXISTS status ON subscriptionBenefit
    TYPE string ASSERT $value IN ["pending", "applied", "skipped", "failed"] DEFAULT "pending";
DEFINE FIELD IF NOT EXISTS details ON subscriptionBenefit
    TYPE object FLEXIBLE DEFAULT {};
DEFINE FIELD IF NOT EXISTS createdAt ON subscriptionBenefit
    TYPE datetime DEFAULT time::now();
DEFINE FIELD IF NOT EXISTS updatedAt ON subscriptionBenefit
    TYPE option<datetime>;
DEFINE INDEX IF NOT EXISTS subscriptionBenefitInvoiceType ON TABLE subscriptionBenefit
    FIELDS invoice, type UNIQUE;

-- Disable checkout for existing installations until an operator enables it.
DEFINE FIELD IF NOT EXISTS payments ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS payments.checkout ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS payments.checkout.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
UPDATE appSettings SET payments.checkout.enabled = false
WHERE payments.checkout.enabled = NONE;

-- Require explicit opt-in for storefront and sale capabilities on upgraded installations.
LET $migrationVersion = (SELECT VALUE version FROM migration ORDER BY time DESC LIMIT 1)[0];
DEFINE FIELD IF NOT EXISTS payments.store ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS payments.store.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD IF NOT EXISTS payments.products ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS payments.products.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD IF NOT EXISTS payments.subscriptions ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS payments.subscriptions.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
DEFINE FIELD IF NOT EXISTS payments.provider ON appSettings
    TYPE option<string>;
UPDATE appSettings SET payments.store.enabled = false
WHERE payments.store.enabled = NONE;
UPDATE appSettings SET payments.products.enabled = false
WHERE payments.products.enabled = NONE;
UPDATE appSettings SET payments.subscriptions.enabled = false
WHERE payments.subscriptions.enabled = NONE;
IF $migrationVersion != "2026.7.2" {
    UPDATE appSettings SET media.tokens.enabled = false;
};

-- Keep the token economy on while leaving media token charges opt-in.
DEFINE FIELD IF NOT EXISTS tokens ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS tokens.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS true;
UPDATE appSettings SET tokens.enabled = true
WHERE tokens.enabled = NONE;

-- Give newly created accounts the monthly supporter token budget.
DEFINE FIELD OVERWRITE tokens ON user
    TYPE int DEFAULT ALWAYS 256 ASSERT $value >= 0 AND $value <= 65536;

-- Rebase historical media charges from 2,048 to 32,768 bytes per token.
IF $migrationVersion != "2026.7.2" {
    UPDATE user SET tokens = 256;
    UPDATE media SET tokens = math::round(tokens / 16.0);
};

-- Record the forward migration version so startup and replay remain deterministic.
UPSERT migration SET version = '2026.7.2', time = time::now()
WHERE version = '2026.7.2';
COMMIT;
