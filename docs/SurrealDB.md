# SurrealDB

This guide links to the official SurrealDB documentation and records the configuration details specific to ClassicForum. Use the upstream documentation for general installation, operation, security, and database administration; check it against the SurrealDB version you deploy.

## SurrealDB Documentation

- [What is SurrealDB?](https://surrealdb.com/docs/surrealdb/introduction)
- [Running SurrealDB](https://surrealdb.com/docs/running/overview.md), including [installation](https://surrealdb.com/docs/explore/cli/install.md), [starting a server](https://surrealdb.com/docs/reference/cli/db/commands/start.md), and [deployment models](https://surrealdb.com/docs/manage/self-hosted/deployment-models.md)
- [Authentication](https://surrealdb.com/docs/surrealdb/security/authentication) and [permissions](https://surrealdb.com/docs/learn/security/authorization/permissions-and-row-level-security.md)
- [RPC protocol](https://surrealdb.com/docs/reference/rest-api/rpc-protocol.md)
- [Backups and recovery](https://surrealdb.com/docs/manage/self-hosted/backups-and-recovery.md), [database export](https://surrealdb.com/docs/surrealdb/cli/export), and [database import](https://surrealdb.com/docs/surrealdb/cli/import)
- [Full documentation index](https://surrealdb.com/docs/llms.txt)

### SurrealQL and Data-Model References

- [SurrealQL reference](https://surrealdb.com/docs/reference/query-language)
- [SELECT and projections](https://surrealdb.com/docs/reference/query-language/statements/select), [SurrealQL idioms and paths](https://surrealdb.com/docs/reference/query-language/language-primitives/idioms), and [record links](https://surrealdb.com/docs/reference/query-language/language-primitives/record-links)
- [CREATE](https://surrealdb.com/docs/reference/query-language/statements/create) and [UPDATE](https://surrealdb.com/docs/reference/query-language/statements/update)
- [Data types](https://surrealdb.com/docs/reference/query-language/language-primitives/data-types) and [operators](https://surrealdb.com/docs/reference/query-language/language-primitives/operators), including value and comparison semantics
- [Database functions](https://surrealdb.com/docs/reference/query-language/functions/database-functions), including [record metadata and existence](https://surrealdb.com/docs/reference/query-language/functions/database-functions/record)
- [Transactions](https://surrealdb.com/docs/learn/querying/concepts-and-guides/transactions) and [query parameters](https://surrealdb.com/docs/learn/querying/concepts-and-guides/parameters-in-queries)
- [Performance best practices](https://surrealdb.com/docs/learn/querying/performance/performance-best-practices) and [record ID best practices](https://surrealdb.com/docs/learn/schema-management/tables-and-fields/record-id-best-practices)

The upstream reference may default to a newer SurrealDB version than the one embedded by this application. Select the matching documentation version when available, and verify version-sensitive behavior against the installed embedded engine.

## Application Query Patterns

Application code accesses SurrealDB through `server/utils/repos/DatabaseQuery.ts`. It binds record IDs as SurrealDB records, normalizes returned record IDs to `table:id` strings, and provides helpers with different result contracts:

- `queryOne<T>()` returns the first row and throws 404 if there is none.
- `queryOptional<T>()` returns the first row or `undefined`.
- `queryAll<T>()` returns all rows; no matches are an empty array.
- `queryValue<T>()` returns a scalar or structured value without unwrapping it as a row. Use it for `FROM ONLY` results and explicit `RETURN` values.

Use `addDuration()` to bind a duration string such as `1d12h` as a native SurrealDB duration. The SDK serializes returned durations as strings when sending JSON responses.

Session duration and username change cooldown validation check the input format before using the SDK's `Duration` to enforce their limits (`1d` to `30d` for sessions, `0s` to `1y` for username changes). Use whole numbers for each unit: `1d12h` works, but `1.5d` does not.

Prefer nested field projections over fetching whole related records or issuing one query per related record:

```sql
SELECT id, user.{ id, name, tokens }
FROM checkout;
```

This keeps the relation nested and selects only the fields the caller needs. If a referenced value is absent, SurrealDB returns `NONE`; in projected objects the client may represent it as `null` or omit the property. Model that as optional at the TypeScript boundary, using `value ?? undefined` when the application contract represents absence as `undefined`. Do not add synthetic `hasOwner`/`issue` flags when the projection itself already distinguishes a missing relation.

When a list of records needs related data, prefer a set-based query such as `WHERE invoice IN $invoices` with `.addRecords("invoices", ids)` over one database request per record. Build a map keyed by the related record ID when combining the batch result with the original rows.

When a record ID is already bound with `.addRecord()`, traverse its fields and relations directly instead of selecting that same record again:

```sql
IF !record::exists($subscription.checkout.user) {
    fn::http(404, "Membership owner not found.");
};
UPDATE $subscription.checkout.user SET tokens += $tokens;
```

Use `record::exists()` for a reference that may be missing. A value returned by a `SELECT ... FROM ONLY` can instead be compared with `NONE`.

For a single optional scalar lookup, `SELECT VALUE ... FROM ONLY ... LIMIT 1` returns the scalar or `NONE`. Consume it with `queryValue<T | null>()`, then map absence to the application type if needed:

```ts
const id = await new DatabaseQuery()
    .addSql(`SELECT VALUE id FROM ONLY subscriptionInvoice WHERE provider.invoiceId = $invoiceId LIMIT 1;`)
    .addParameter("invoiceId", invoiceId)
    .queryValue<string | null>()

return id ?? undefined
```

Keep mutation result shapes explicit. `CREATE ONLY` and `UPDATE ONLY` return one record; ordinary `CREATE` and `UPDATE` return arrays, even when targeting one record ID. Capture a generated record once when later statements need its ID:

```sql
LET $operation = CREATE ONLY paymentAdjustment SET
    provider = $provider,
    kind = "membership_cancellation",
    target = $subscription,
    events = [],
    status = "pending",
    cancelAtPeriodEnd = true;
LET $updated = UPDATE $operation SET status = "completed";
RETURN { id: $operation.id, updated: $updated };
```

`DatabaseQuery.addTransaction()` wraps the SQL block in a transaction and returns its final value; pair a deliberate structured `RETURN` with `queryValue<T>()`. If you capture an ordinary `UPDATE` result, account for its array shape; `UPDATE ONLY` returns one record. A full record object captured before an update is a snapshot, but a bound record ID can be traversed after the update to read its current fields. Prefer the mutation result when the caller needs the updated record. Avoid re-selecting a record solely to recover an ID or mutation result already available from the write.

For the complete query, transaction, schema, and migration conventions used by contributors, see the [SurrealQL skill](../.github/skills/surrealql/SKILL.md).

## Domain-Specific Database Functions

Use a database function when it owns a cohesive domain invariant shared across workflows, not merely to wrap query text. Give it typed inputs and a deliberate result contract; callers should handle documented statuses such as `debited`, `already_debited`, and `insufficient_balance` explicitly. Keep provider I/O and target-specific eligibility, correlation, and side effects in the owning manager workflows.

## Cross-Field Schema Assertions

Use field-level `ASSERT` expressions with `$this` to enforce stable relationships between fields at the database boundary. This can constrain discriminator-to-target or discriminator-to-state combinations without adding a database event or splitting one domain record into near-duplicate shapes:

```sql
DEFINE FIELD kind ON paymentAdjustment
    TYPE string
    ASSERT $value IN ["provider_adjustment", "voluntary_refund", "membership_cancellation"]
        AND ($value != "membership_cancellation" OR $this.cancelAtPeriodEnd != NONE);

DEFINE FIELD target ON paymentAdjustment
    TYPE record
    ASSERT (
        ($this.kind IN ["provider_adjustment", "voluntary_refund"] AND record::tb($value) IN ["checkout", "subscriptionInvoice"])
        OR ($this.kind = "membership_cancellation" AND record::tb($value) = "subscription")
    );

DEFINE FIELD refundInvoice ON paymentAdjustment
    TYPE option<record<subscriptionInvoice>>
    ASSERT $value = NONE OR (
        $this.kind = "membership_cancellation"
        AND record::exists($value)
        AND $value.subscription = $this.target
    );

DEFINE FIELD cancelAtPeriodEnd ON paymentAdjustment
    TYPE option<bool>
    ASSERT (
        ($this.kind = "membership_cancellation" AND $value != NONE AND ($value = true OR $this.refundInvoice != NONE))
        OR ($this.kind != "membership_cancellation" AND $value = NONE)
    );
```

An assertion on an `option<T>` field is not evaluated when that field is omitted. If a field is required only for one kind, enforce its presence from an always-written discriminator field, as `kind` does above, and use the optional field's own assertion to reject it for other kinds. Verify valid, invalid, and omitted-field cases with a disposable database using the installed SurrealDB runtime.

## ClassicForum Database Modes

ClassicForum supports an embedded database and a separately operated remote database. Embedded SurrealDB is the default and simplest single-host deployment. See the [Production Quickstart](Quickstart.md) for packaged installation and service setup, or the [Contributing](Contributing.md) for development configuration.

For the embedded mode, the environment selects the in-process engine and a persistent RocksDB path:

```dotenv
NUXT_SURREAL_INFO_TYPE=embedded
NUXT_SURREAL_INFO_URL=rocksdb://../data/database/default.db
```

For remote mode, point the app at an HTTP(S) RPC endpoint that ends in `/rpc` and select the namespace and database:

```dotenv
NUXT_SURREAL_INFO_TYPE=remote
NUXT_SURREAL_INFO_URL=https://db.example.internal:8000/rpc
NUXT_SURREAL_INFO_NAMESPACE=forum
NUXT_SURREAL_INFO_DATABASE=production
NUXT_SURREAL_INFO_USERNAME=
NUXT_SURREAL_INFO_PASSWORD=
```

The app host must be able to resolve and reach the endpoint. Restrict database network access to trusted clients and protect credentials as secrets. The production installer requires a username and password in remote mode and validates that the URL ends in `/rpc`.

### Authentication Scope

ClassicForum currently supplies only the SurrealDB username and password when authenticating. This uses a root-level SurrealDB system user; `NUXT_SURREAL_INFO_NAMESPACE` and `NUXT_SURREAL_INFO_DATABASE` select the app's working namespace and database but do not reduce the credential's privilege scope. Keep the RPC service private and use a unique, strongly protected credential. Namespace- or database-scoped credentials are not configurable through the current app settings.

`NUXT_SURREAL_ADMIN_EMAIL`, `NUXT_SURREAL_ADMIN_NAME`, and `NUXT_SURREAL_ADMIN_PASSWORD` are separate: they create the initial ClassicForum account when its database is empty. They are not SurrealDB server credentials. Configure all three for a fresh app database, or leave all three blank when an app account already exists.

### Startup and Health

ClassicForum loads database settings when the app process starts. Changing them requires an app restart, not a rebuild. On startup, the app applies its schema and pending migrations before reporting ready. Avoid concurrent app starts against the same database while a deployment may apply migrations.

Check `GET /api/health` after starting the app. A healthy response reports both the app and database as `ready`; a `503` means startup or a required health check has failed. Inspect both app and database logs before retrying. See [Architecture](Architecture.md#runtime-topology-and-lifecycle) for the startup and health-check behavior.

For procedures to back up and restore the app data, see [Backups](Backups.md).
