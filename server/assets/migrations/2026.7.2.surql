BEGIN TRANSACTION;

-- Remove the fallback so media records must store the actual charged token amount.
DEFINE FIELD OVERWRITE tokens ON media
    TYPE number;

-- Persist provider checkout sessions with line-item snapshots and a computed total; checkout IDs are idempotency keys.
DEFINE TABLE IF NOT EXISTS checkout SCHEMAFULL;
DEFINE FIELD IF NOT EXISTS user ON checkout
    TYPE record<user>;
DEFINE FIELD IF NOT EXISTS provider ON checkout
    TYPE string;
DEFINE FIELD IF NOT EXISTS providerCheckoutId ON checkout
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
DEFINE FIELD IF NOT EXISTS items.*.currency ON checkout
    TYPE string ASSERT $value = /^[a-z]{3}$/;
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
    TYPE datetime DEFAULT time::now();
DEFINE INDEX IF NOT EXISTS checkoutProviderCheckout ON TABLE checkout
    FIELDS provider, providerCheckoutId UNIQUE;
DEFINE INDEX IF NOT EXISTS checkoutUserCreated ON TABLE checkout
    FIELDS user, createdAt;

-- Deduplicate verified webhook deliveries by provider and event ID.
DEFINE TABLE IF NOT EXISTS paymentEvent SCHEMAFULL;
DEFINE FIELD IF NOT EXISTS provider ON paymentEvent
    TYPE string;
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
DEFINE INDEX IF NOT EXISTS paymentEventProviderEvent ON TABLE paymentEvent
    FIELDS provider, event.id UNIQUE;

-- Disable checkout for existing installations until an operator enables it.
DEFINE FIELD IF NOT EXISTS payments ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS payments.checkout ON appSettings
    TYPE object DEFAULT ALWAYS {};
DEFINE FIELD IF NOT EXISTS payments.checkout.enabled ON appSettings
    TYPE bool DEFAULT ALWAYS false;
UPDATE appSettings SET payments.checkout.enabled = false
WHERE payments.checkout.enabled = NONE;

-- Give newly created accounts the monthly supporter token budget.
DEFINE FIELD OVERWRITE tokens ON user
    TYPE int DEFAULT ALWAYS 256 ASSERT $value >= 0 AND $value <= 65536;

-- Rebase historical media charges from 2,048 to 32,768 bytes per token.
LET $migrationVersion = (SELECT VALUE version FROM migration ORDER BY time DESC LIMIT 1)[0];
IF $migrationVersion != "2026.7.2" {
    UPDATE user SET tokens = 256;
    UPDATE media SET tokens = math::round(tokens / 16.0);
};

-- Record the forward migration version so startup and replay remain deterministic.
UPSERT migration SET version = '2026.7.2', time = time::now()
WHERE version = '2026.7.2';
COMMIT;
