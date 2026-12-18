# Architecture

This document explains how ClassicForum is structured and how its main pieces fit together.

## 1. Product and System Overview

ClassicForum is a self-hosted forum platform built as a Nuxt 4 full-stack app with SurrealDB.

High-level architecture:
- Frontend: Nuxt app under `app/` (pages, layouts, components, stores, plugins)
- Backend: Nitro server under `server/` (API routes, middleware, plugins, utilities)
- Data contracts: shared TypeScript interfaces under `shared/types/`
- Persistence: SurrealDB schema and migrations under `server/assets/`
- Static/public assets: `public/` and media files written to `DATA_PATH`

Deployment model:
- Single process app serving UI + API
- SurrealDB mode can be:
  - `remote` via RPC (see [SurrealDB](SurrealDB.md))
  - `embedded` via node engines in-process

## 2. Repository Boundaries

### 2.1 Frontend (`app/`)

- `app/app.vue`: global shell, top-level initialization, modal orchestration
- `app/pages/`: file-based routes
- `app/layouts/`: layout variants (`default`, `middle`, `simple`)
- `app/components/`: shared UI and feature-specific components
- `app/utils/`: composables/stores (`session`, `settings`, `cache`, `events`, etc.)
- `app/plugins/`: client/runtime plugins (directives, error handling, markdown)
- `app/assets/scss/`: global styles, variables, mixins, animation/spacing definitions

### 2.2 Backend (`server/`)

- `server/api/`: HTTP route handlers (auth, content, moderation, admin, developer)
- `server/middleware/protection.ts`: global request protection (rate limiting)
- `server/plugins/01.startup.server.ts`: startup schema/migration sync, default account setup, and health status
- `server/middleware/00.startup.ts`: blocks requests until startup is ready and serves the unavailable response
- `server/plugins/errorHandler.ts`: server-side error capture/logging; non-API 404s are omitted to avoid recording unmatched-page and scraper requests
- `server/plugins/cleanup.ts`: stops scheduled tasks and closes the database on shutdown
- `server/routes/cdn/`: media delivery endpoints
- `server/utils/`: function-based backend helpers and composables
- `server/utils/repos/`: class-based backend utilities, general managers, and repository workflows
- `server/utils/payments/`: payment services and payment-specific managers
- `server/assets/schema.surql`: schema definitions and table-level rules
- `server/assets/migrations/<version>.surql`: ordered, versioned migrations

### 2.3 Shared (`shared/`)

- `shared/types/index.ts`: core domain contracts
- `shared/types/requests.ts`: reusable API request and response contracts
- `shared/types/previews.ts`: narrow UI preview and search-result contracts
- `shared/utils/`: cross-boundary helpers (`roles`, `Validator`, `traits`, etc.)

Define each form/API validation rule once in [Validator.ts](../shared/utils/Validator.ts). Pass the same typed field rule from `rules` to `useValidation().check(rule, value)` in forms and `.match(value, rule, field)` on the server. Bind `rule.html` to native inputs, or read the appropriate limit for a shared editor component. Text rules count trimmed input for `minLength` by default; `minLengthMode: "raw"` preserves existing contracts such as post, link, and gallery titles. Maxima always count the submitted value, and only the maximum is exposed to HTML. Rules do not change the submitted value or decide whether a field may be omitted.

Integer rules validate safe integers and expose `min`, `max`, and `step: 1` for native number inputs. To preserve a control's larger increment, set its `step` after `v-bind="rule.html"`. The override applies only to the input, not to server validation. When the control displays different units, convert the bounds from the rule and keep validation in the submitted unit, as with the topic cooldown (minutes in the form, seconds in the request).

Use [RequestValidator](../server/utils/repos/RequestValidator.ts) when `.confirm()` should throw an HTTP 400 error for invalid input. Pass `new RequestValidator(name, body)` to reject a missing or non-object body before accessing its fields. Use `new RequestValidator(name)` for standalone checks that do not need a body guard. These checks use the same HTTP error format and keep H3 out of the shared module. Use the shared `Validator` directly for non-HTTP checks.

Use `Validator.string()` for a direct string check or `rules.string` when composing a type-only check into an array, optional field, or field map. Neither checks whether text is nonempty unless the call adds that requirement. Use `.require(condition, message, field?)` for a condition involving multiple fields; it accumulates an issue without throwing. Keep workflow-specific checks (such as draft completeness and server-only request limits) distinct rather than tightening one workflow to match another.

The link editor, publication endpoint, and preview endpoint use `rules.link.url` to require HTTP or HTTPS and cap the submitted URL at 2,048 UTF-16 code units. Preview destination and fetch checks remain server-side.

Registration, profile edits, and password reset use the account field rules under `rules.user`. Keep workflow checks such as password confirmation and username availability separate from these format checks.

Use `rules.topic.name` for a bare topic name and `rules.record.id` for a full record ID such as `topic:general`. Use `.recordId(value, field, table)` for a direct table-specific check or `recordIdRule(table)` to pass that same check to `.array()`, `.optional()`, or `.fields()`.

For fixed choices, use the rule's `values` to render options and `accepts(value)` to narrow values read by the UI. On the server, pass the rule directly to `Validator.array(value, field, rule, options)` when every item uses the same rule. Use `allOf(rule, ...)` to combine existing rules on the same value without short-circuiting or changing issue order. Use an item callback when checks depend on the index or on individual fields. Both forms retain indexed field paths and accumulate errors.

Use `Validator.optional(value, rule, field)` in a validation chain, or `optionalRule(rule)` inside a field map. Both skip only `undefined`; `null` and empty strings still go through the rule. Use `.optional(value, callback, field?)` for multiple checks on the same field. Checks inside the callback inherit its path.

Use `arrayRule(itemRule, limits?)` to compose an entire collection into a rule for `.optional()`, `.fields()`, or `.match()`. For example, comments and drafts use `rules.content.tags` to check a list of tags. Collection rules accumulate length and item issues with indexed paths. Single-field form warnings use the first reason; read `validator.issues` to display every indexed issue.

Prefer `.match()` for a single field. Use `Validator.fields(value, fieldRules, scope?)` to group several fields with one rule each or when the map also serves as an allowlist. Pass an existing rule group directly when it contains exactly the fields you want to validate, as with `rules.recording` for the title and description. `.fields()` rejects non-objects, so a separate constructor guard is unnecessary when the body is passed directly to it. Pass `{ strict: true }` as the fourth argument to reject unknown keys before checking field values. Use `Validator.keys()` separately when the allowed keys differ from the field map.

Use `objectRule(fieldRules, options?)` to place a nested field map inside another object, an array, or an optional field. It uses the same validation as `.fields()`, including ordered errors and relative paths. Strict checking applies only where it is requested.

Define either `error(value)` for a single message or `issues(value)` for ordered messages with relative paths, never both. Forms and requests use the same diagnostics. Use `useValidation().messages(fields)` with `{ rule, value, label }` entries to collect the first warning per field in field order. Use `validator.issues` for all issues as an ordered snapshot of `{ path, message }` entries; an empty path identifies an unscoped issue. `errorMessage` joins those issues into the existing API error text.

## 3. Runtime Topology and Lifecycle

### 3.1 Nuxt runtime

Nuxt runs in SSR mode by default with selected route groups configured as CSR-only in `nuxt.config.ts` route rules (admin/developer/editor/moderator/profile, settings, and Store routes).

Boot sequence:
1. App process starts and loads runtime config from env.
2. Startup sets health to `starting` and initializes the database through `DatabaseQuery`.
3. A fresh database receives `schema.surql`, which records the current app version.
4. Later starts apply versioned migration files newer than the database version, in numeric order. Each file records its version in the same transaction as its changes. Development startup replays the migration matching the current application version after fresh schema setup or upgrades, so edits to the active migration can be tested without resetting the database.
5. A default account is created when the account table is empty. The first account requires all three `DEFAULT_USER_*` values.
6. Startup sets health to `ready`. Until then, `/api/health` remains available and reports the attempted version if a migration fails; after migrations succeed, it reports the app version. Other requests receive a 503 and browser requests use `/unavailable`.
7. The unavailable page bypasses the normal app shell and settings fetch. Normal client startup loads app settings through `app/app.vue`.

### 3.2 Frontend initialization path

In `app/app.vue`, the shell initializes:
- SEO metadata
- App settings fetch (`useSettings().refresh()`)
- Global UI events for login/user manager/feedback/popup
- Window viewport CSS variable management for mobile height correctness

The app root uses a viewport-height flex column. The navbar takes its natural height and `main.page` fills the remainder. Ordinary pages scroll in `main.page`; feeds, subtabs, and editors keep their existing scroll containers. Only image and gallery details make `main.page` a size container, so their media can use the available page dimensions without estimating the navbar height.

Published Post, Link, Thread, Gallery, and Recording detail pages use `app/utils/contentMetadata.ts` for consistent server-rendered Open Graph, Twitter Card, and canonical metadata. Access-controlled content uses its public excerpt and omits member-only images.

The `useSettings()` store exposes computed payment capabilities (`canUseTokens`, `canViewTokenOffers`, `canPurchaseTokens`, `canViewMembershipOffers`, and `canPurchaseMemberships`) so UI gates share the server's capability dependencies. Membership sales are independent of token use; paid invoices grant token stipends only while token use is enabled.

Feed actions and editor tabs use the same `useSettings()` publishing checks. In publication mode, signed-out visitors can get a sign-in hint, but only signed-in authors can open the Post editor. The server enforces publishing permissions. Video and Poll have separate editor visibility settings because they cannot be published yet.

### 3.3 API request path

Typical API request lifecycle:
1. Incoming request enters Nitro.
2. Global middleware (`server/middleware/protection.ts`) may enforce route-specific rate limit.
3. Route handler in `server/api/**` executes.
4. Handlers authenticate (when required) through `authenticateRequest`.
5. Data access runs through `DatabaseQuery` (SurrealQL + parameters/record IDs).
6. Errors are surfaced with `createError` and logged by Nitro error handler plugin.

## 4. Data Architecture

### 4.1 Type contract model

Core interfaces live in `shared/types/index.ts` and include:
- `User`, `Account`, `Session`
- `Post`, `Link`, `Comment`, `Thread`, `Draft`, `Gallery`
- `Topic`, `Pin`, `Notification`, `Feedback`, `Report`
- `Image`, `Audio`
- `AppSettings`

Design pattern:
- Most content entities implement vote/score semantics via `Voteable` and `Sortable` style interfaces.
- IDs use Surreal record IDs (`table:id` shape) and are commonly represented as `TYPE & string`.
- The `Content` interface captures shared record, vote, author, time, tags, and required lifecycle fields for publishable records, including Audio. Content and media user projections use `UserSummary` (`id`, `name`, and `roles`); workflows needing full user data retain `User`. Retained tombstones use `status: "deleted"` rather than a separate boolean; uploaded file assets stay separate from publication records.

### 4.2 Schema ownership

`server/assets/schema.surql` defines:
- Table definitions and field constraints
- Computed fields
- Database events
- Record relations
- Uniqueness/index constraints

Fresh installs use `server/assets/schema.surql` and record the current app version in the migration version table.

Subsequent starts read `server/assets/migrations/<version>.surql`, apply files newer than the latest applied migration in numeric order, and record each version in its migration transaction. Each migration must be safe to replay. Its version marker must be upserted with a fresh timestamp so replaying an earlier migration moves the database version back and startup reapplies only the later suffix. New migration files should wrap their changes and version upsert in a transaction.

### 4.3 Core Entities and Relationships

- `user` owns authored entities and links to account records
- `account` stores credentials and links identity to a `user`
- `session` links auth token identity to an `account`
- `topic` content collections are computed backlinks from posts, links, threads, galleries, and recordings; database events prune topics after their last content association is removed unless moderators remain.
- `topic` stores optional current rules text; revision history is tracked separately.
- `pin` targets posts, links, threads, or galleries and is scoped to either the app home feed or one topic.
- `post` contains title/content and may include comments/images
- `link` contains a title, destination URL, optional preview metadata, and discussion/topics
- `thread` supports chain/reply patterns and quoting
- `gallery` publishes a group of uploaded image assets as one feed item
- `report` references moderation targets
- `feedback` captures product input
- `appSettings` controls runtime behavior toggles
- `error` stores structured server failures for diagnostics

### 4.4 Account Deletion and Content Attribution

- The `user` owner remains required on content. The reserved `user:deleted` record, displayed as `deleted`, owns content whose account has been removed.
- The content-retention flow removes the account and reassigns authored content and retained report/moderation attribution to `user:deleted`.
- The full-delete flow removes unreferenced authored content. Content with replies, quotes, or comments is redacted in place and reassigned to `user:deleted` so discussion references remain valid; unused media is queued for cleanup.
- Both flows reject with `409` while payment activity is unresolved: creating or open checkouts, completed checkouts awaiting token fulfillment or subscription linkage, pending/active/overdue subscriptions, pending invoices or benefits, and pending/review payment adjustments.
- Once payment operations are resolved, checkout ownership is reassigned to `user:deleted` while payment events, adjustments, invoices, benefits, and payment-history links are retained. User references used only for payment-history or adjustment attribution are unset when the account is removed.
- Discussion records are retained, and historical votes are not rewritten when an account is deleted. This can leave vote entries referring to a removed user ID.
- Both flows require the current password and an exact username confirmation, then remove the account and its sessions/private account data transactionally.

## 5. Authentication and Authorization

Auth implementation resides in `server/utils/auth.ts`:
- `SessionManager.add`: creates session + cleanup of stale/invalidated sessions
- `authenticateLogin`: credential verification and session issue
- `authenticateToken`: token-to-session lookup and fetch account + user context
- `authenticateRequest`: standard guard for protected handlers
- `invalidateSession`: logout/invalidation path

SSR identity and private access:
- `server/middleware/privateAccess.ts` validates the `cf_session` HttpOnly cookie through `SessionManager` and attaches the session to `event.context.auth` for server rendering. Anonymous protected-page requests redirect to `/access` with a validated same-site return path; `app/middleware/privateAccess.global.ts` applies the matching policy during client-side navigation.
- The `admin.access.private` setting gates protected APIs and CDN media independently of registration mode. Protected API requests remain bearer-token-only; private media can use the SSR cookie or bearer token. Health, static assets, public settings, and necessary login, account, and registration routes remain available as defined by the middleware.
- Login, registration, and bearer-authenticated profile selection set or synchronize the cookie. Logout clears it only when the cookie matches the supplied session. `SessionManager` remains authoritative for expiry and invalidation; authenticated SSR output is marked private and not shared-cached.

Client auth state is managed in `app/utils/session.ts`:
- Access tokens and saved profiles persist in local storage. Ordinary client requests only use the active token when the tab is signed in.
- SSR initializes the client session identity from only `id`, `name`, `roles`, and `traits`; the session token and cookie are not hydrated.
- `useLoginAction()` opens UserManager when saved profiles exist and the Login dialog otherwise; both the navbar and Access page use the same action.
- Account and topic profile editors block local account switches during saves and prompt before discarding unsaved edits. A switch from another tab resets the editor; in-flight photo requests retain their original session and cannot update the new account's view.
- A session-authentication 401 clears the matching active token, resets the tab's authenticated state, and publishes the normal clear-logout event. Unrelated 401s and tokens replaced during an in-flight request do not invalidate the current session.
- The client clears session storage before initializing the app when a tab has no app-version marker or its marker differs from the running package version. This resets the active sign-in and session-scoped `useCache()` values for that tab without clearing local storage or values explicitly stored there through `useCache()`. Reloads on the same version keep the tab's state.
- Profile hydration via `/api/profile`
- Login/logout flows and event publication

Roles:
- `admin`
- `developer`
- `moderator`

Role checks are applied in route handlers and page middleware as needed.

## 6. Content, Moderation, and Feedback Flows

### 6.1 Content flows

- Posts, links, comments, threads, galleries, and drafts have dedicated API endpoints under `server/api/`. The Editor Drafts tab provides a shared list and resume surface; `useDrafts(type)` centralizes type-specific restoration, saving, and Ctrl/Cmd+S while each editor retains its publish validation. Drafts may be incomplete, image staging is isolated per editor, and successful publishing removes the saved draft.
- Voting endpoints operate per target ID (`/api/vote/[id]/*`).
- Discovery/feed endpoints aggregate content for major browse views.

### 6.2 Moderation/reporting

- Reports are created through report endpoints and surfaced in admin and moderator-facing routes. There is one report record per subject; each submission appends `{ user, reason, time }` to `complaints`. Adding a complaint does not change report status, moderator, creation time, or history.
- Report records expose the subject owner and topic associations as computed fields. The top-level `time` is report creation time; complaint and history entries have independent event times.
- Comment reports use the comment as their subject, resolve ownership to its author, and inherit topic scope from the containing post or gallery. Moderation quarantines only the comment; the comment and its replies remain in discussion context, while its text is hidden in the discussion and excluded from search until restored. Moderator report cards identify the reported comment and navigate to its anchor in the containing discussion. Topic removal is unavailable for comment reports because comments do not own topic associations.
- Audio is a reportable Content subject with no topic scope, so its reports are reviewed in the admin-only global queue. Removing Audio quarantines it, removes it from the active public list, restricts CDN playback to admins, and notifies the owner and complainants; the owner can appeal.
- Report complaints, appeals, moderation decisions, reopen actions, and topic removals require nonempty text after trimming. Reasons and decision messages are preserved in complaints or history.
- Topic-scoped moderation tools use a nested page shell under `app/pages/topic/[topic]/tools.vue`; report queues live at `app/pages/topic/[topic]/tools/reports.vue` and are backed by `server/api/topic/[topic]/reports.ts`. The public topic page remains separate.
- Report statuses are `pending`, `removed`, `appealed`, `denied`, and `closed`. Workflow actions append entries to `history`; its action string is intentionally unconstrained, and `changes` holds action-specific details.

| Current status | Action | Next status | Content effect | Moderator effect |
| --- | --- | --- | --- | --- |
| Any status except `appealed` | Approve/update decision (`report.approved`) | `closed` | Active; restore if quarantined | Set to deciding moderator |
| Any status except `appealed` | Remove content (`report.removed`) | `removed` | Quarantine active or archived content | Set to deciding moderator |
| `removed` | Submit appeal (`report.appeal.submitted`) | `appealed` | Remains quarantined | Keep original moderator |
| `appealed` | Accept appeal (`report.appeal.accepted`) | `closed` | Active | Set to appeal reviewer |
| `appealed` | Reject appeal (`report.appeal.rejected`) | `denied` | Remains quarantined | Set to appeal reviewer |
| Any status except `appealed` | Reopen (`report.reopened`) | `pending` | Active if quarantined | Clear moderator |
| `pending` | Remove one topic (`report.topic.removed`) | `pending` | Remove only that topic association | No change |

An appeal can be submitted once per report, only by the subject owner, and only while removed content is quarantined. A different moderator must decide it. Pending appeals cannot be approved, removed again, or reopened through the ordinary decision routes. Reopening an already-pending report is permitted and appends a pending-to-pending reopen entry. Topic removal is available only for pending reports and only to a moderator assigned to that topic.
- Report audit records are generated from newly appended history entries in the same database action, avoiding a second manual audit write. Notifications go to the content owner and complainants when content is removed; appeal decisions and restoration notifications go to the owner.
- Global report APIs are admin-only. Topic-scoped report APIs allow admins and assigned topic moderators, and verify that the report subject belongs to the topic.
- Reports whose subject no longer exists are omitted from both queues and deleted by a scheduled cleanup task.
- Topic moderation/request features exist and are evolving.

### 6.3 Feedback

- Feedback submission and dismissal flows are wired through `server/api/feedback/**` and related admin views.

### 6.4 Moderator Role Surface

The moderator role has expanded beyond global moderation pages and now includes topic-level workflows.

Topic moderation currently works as follows:
- Topic-level moderation pages enforce moderator role checks in page middleware.
- Topic-scoped moderation APIs enforce moderator role checks server-side.
- Report review and related-topic moderation flows can be performed from topic surfaces without requiring admin role.

When expanding moderation, keep the moderator/admin boundary clear and document any change in scope.

## 7. Media Pipeline

Media path components:
- Upload API handlers: `server/api/image/upload.ts`, `server/api/audio/upload.ts`
- Processing/writing: `server/utils/media.ts`
- Serving: `server/routes/cdn/image/**` and `server/routes/cdn/audio/**`

Flow:
1. Client uploads file.
2. Server validates/processes media.
3. A generic media asset is created with its category and shared storage metadata.
4. File is written to filesystem.
5. The image editor publishes selected image assets together as one gallery; audio publication creates a typed publication referencing one audio asset. Publications own user-facing metadata, topics, visibility, and engagement.
6. CDN routes serve files according to asset category and publication lifecycle.

Image uploads accept GIF, WebP, PNG, or JPEG; audio uploads accept MPEG Layer III. MIME declarations must match the detected file contents before records or token charges are created.

Media deletion and refunds are transactional; the file is removed later by the `mediaTrash` worker. The worker processes up to 100 due entries per pass, records retry time and diagnostics on failures, and leaves failed queue records and files intact. Historical cross-category media formats remain addressable under their original storage directory and are included in cleanup support.

Image and audio uploads create category-specific assets in the shared `media` table. Image-only metadata remains on image assets; audio publication records carry the shared Content lifecycle fields and reference their media asset. The public audio list filters to active publications, while detail reads include lifecycle status and comments; non-active playback is limited to admins. Unpublished audio assets can be previewed or manually removed by their owner. Published Recordings can be removed by their owner or an admin; deletion transactionally removes and refunds the audio asset, queues its file for cleanup, and prunes orphaned topics. If comments exist, the Recording is redacted and retained with its discussion; otherwise the publication is deleted. The CDN serves active published audio publicly and keeps staged audio private to its owner, using byte-range streaming to support playback seeking.

## 8. Configuration and Settings

Runtime configuration is defined in `nuxt.config.ts` and env variables.

Key env groups:
- App identity and URL: `PORT`, `NUXT_PUBLIC_BASE_URL`, `NUXT_PUBLIC_SITE_TITLE`, `NUXT_PUBLIC_SITE_TITLE_SHORT`
- Developer info captures the build timestamp and Git revision/ref automatically, and displays the package version, current browser origin, and development/production mode. It reads only an explicit public metadata allowlist; private runtime settings remain server-side.
- Trusted reverse proxies: `NUXT_TRUSTED_PROXIES` (comma-separated IP addresses or narrow CIDRs; empty means no forwarded-header trust)
- Media storage path: `NUXT_DATA_PATH`
- Surreal connection: `NUXT_SURREAL_INFO_TYPE`, `NUXT_SURREAL_INFO_URL`, namespace/database, credentials
- Required first default account: `NUXT_SURREAL_ADMIN_*` (may be blank after an account exists)
- SMTP: optional `NUXT_SMTP_*` email delivery settings
- Email spool limits: `appSettings.email.spool` stores the daily limit (default 100), batch limit (10), and retry count (3 retries after the initial attempt). The worker is scheduled every 10 minutes; pending/retrying messages are transactionally claimed before SMTP so concurrent workers cannot send the same queue record. `sending` records count toward the daily limit and are not automatically recovered after interruption, since SMTP may already have accepted the message. SMTP credentials remain in `NUXT_SMTP_*` environment settings.

The production installer loads canonical `NUXT_*` values from the shared `.env` and uses the same launch path for systemd and foreground runs. Install saves `--service-name` in that file for later commands; `SERVICE_NAME` can override it for one command. Nuxt reads runtime values on each process start, so changing deployment settings and restarting does not require rebuilding the release. This setup targets fresh deployments; migration of prior environment files is out of scope.

`AppSettings` runtime configuration is persisted in DB and exposed through settings APIs and admin settings UI.

Community notifications flow through `NotificationManager`: in-app creation follows `userSettings.notifications.inApp`, while email queueing independently follows `userSettings.notifications.email`. Email notifications default to off for new and migrated users. Confirmation and password-reset emails remain transactional and are unaffected by this preference; opted-in notification emails are queued for the scheduled spool.

## 9. Error Handling and Observability

Server-side:
- `server/plugins/errorHandler.ts` logs errors except for non-API 404s. Nitro returns JSON for API errors, including browser requests to `/api/`. Nuxt renders errors for page requests.
- `GET /api/health` returns the app health report. It returns `200` only after startup migrations are marked complete and a cheap SurrealDB query succeeds; otherwise it returns `503` with check details.

Client-side:
- `app/plugins/errorHandler.ts` and hint systems expose user-facing feedback.
- `app/error.vue` links back to Home. `/search` redirects to `/feed/search` with the same filters when Search is enabled. When Search is disabled, the shortcut returns a 404 with the Home link.

Errors are captured today. The app does not expose a metrics exporter or record successful requests.

## 10. Security Model

Present controls:
- Session-based authentication
- Role gates for privileged routes/actions
- Global rate limiting middleware for auth and email confirmation endpoints
- Client IPs from `X-Forwarded-For` are used only when the connecting socket is in `NUXT_TRUSTED_PROXIES`; otherwise the socket address is used
- Referral token grants are idempotent and constrained to one claim per claimant account
- Server-side validation and controlled mutation patterns through API handlers
- Developer query tooling is restricted to `developer` role users
- Developer query audit integrity is protected by blocking direct queries against the `developerQuery` table

For every new write endpoint, review rate limits, replay protection, authorization, idempotency, and state constraints.

### Recommended Anti-Spam Defaults

For a small community, use these as site-wide starting recommendations, not as a description of all current enforcement:
- Posting: allow at most one new post, thread, or gallery per account per topic per minute; edits do not count. This limits bursts while leaving normal discussion usable.
- Media: use a 10 MB image limit and a 100 MB audio limit when audio is enabled. Keep video disabled until its publishing flow is supported; lower limits when storage or processing capacity is constrained.
- Reports: put the first report into the moderator queue and prioritize a subject after reports from five distinct accounts. Never hide or delete content automatically based only on report counts.

The current in-memory rate limiter allows five requests per minute per trusted client address on selected exact and pattern-matched routes. Generic and content-specific report submissions share one budget. Account confirmation sends additionally allow one request per account per minute and three per normalized recipient email per hour. Rate-limit counters are process-local and are not shared across service replicas. Topic posting cooldowns are enforced separately as described below. Media upload limits are configurable; current defaults are 10 MB for images and 100 MB for audio, while video defaults to 500 MB but is disabled. The existing `moderation.threshold` setting applies to moderator requests, not reports. Broader write-path protections are tracked separately from the report-submission limit.

Topic moderation settings are stored per topic. New topics and migrated records default to a 60-second posting interval and a priority-report threshold of five distinct reporters; schema defaults supply missing values. The interval accepts 0 to 3600 seconds, with 0 disabling the cooldown. Post, thread, and gallery publication checks each selected topic, and a cooldown on any selected topic rejects the submission. Reports are prioritized in topic-scoped queues when pending or appealed reports reach that topic's distinct-reporter threshold; this does not hide or remove content. Publications without topics have no topic cooldown.

## 11. Startup, Migrations, and Default Account

`server/plugins/01.startup.server.ts` handles startup setup:
- Reads the fresh schema or pending versioned migrations from server assets storage
- Completes database setup before normal runtime activity
- Starts registered scheduled tasks after migrations; each task runs once before its interval begins
- Creates the required default account when the account table is empty
- Throws a blocking startup error if migrations fail or an empty database lacks complete `DEFAULT_USER_*` values
- Reports startup failures through `/api/health` when Nitro starts far enough to serve it. Earlier failures stop the process before health checks are available.

Startup registers scheduled tasks with stable IDs in `server/utils/repos/ScheduledTaskService.ts` and starts the service after migrations and account setup. `ScheduledTaskService` owns task definitions and execution orchestration, using each task's persisted interval for its timer; `ScheduledTaskManager` owns database persistence and completion timestamps. Intervals currently use the schema default and are not yet configurable (see Ticket 0226). An unpaused task runs on startup unless any task run completed within its interval; recurring runs then begin after a full interval from service start. This avoids duplicate work after development restarts without calculating an exact remaining delay. Overlapping executions are skipped. Developers can inspect, manually run, pause, or resume tasks from the Developer > Tasks page, and can request graceful stop through the Developer API. Pausing prevents future recurring executions but does not cancel in-flight work; graceful stop waits only for work in the serving process. The UI derives run duration and next-run estimates from persisted timestamps rather than storing them, so the estimate may differ from the restarted timer's schedule. Each app instance executes independently, and run history does not identify an instance. During shutdown, the service clears intervals and waits for local in-flight work before the database closes.

Schema changes must update TypeScript contracts and Surreal schema or migrations together.

## 12. Contributor Working Model

### 12.1 Core Rules

- All API writes must go through authenticated/authorized handlers where required.
- Shared types and Surreal schema must stay aligned.
- Data shape changes must include any required migrations.
- Use `DatabaseQuery` for database access.
- Keep route and component placement aligned with Nuxt 4 app-directory conventions.
- Use Nuxt auto-imports in the matching runtime context: app code can use exports from `app/composables` and `app/utils`, while server code can use exports from `server/utils`. Check `nuxt.config.ts` for configured `imports.dirs` (currently `shared/types`); avoid redundant imports for auto-imported helpers and keep app/server boundaries intact. Type-only imports may remain explicit.

### 12.2 Server API Style

- Keep `server/api/**` route handlers thin when behavior can live in a focused `server/utils/**` helper or composable.
- Keep class-based backend utilities and general managers in `server/utils/repos/`, payment-specific classes in `server/utils/payments/`, and function-based helpers and composables in `server/utils/`.
- `CommentManager` owns comment creation, editing, and deletion persistence. Its `create` workflow applies block, discussion-lock, and slow-mode checks before sending best-effort reply notifications; comment routes retain authentication and request validation.
- `PostManager` owns post detail, publication, editing, and deletion, including image-attachment rules and discussion-preserving cleanup; it uses `PublicationAccessManager` for gated-post response redaction.
- `ThreadManager` owns thread detail, publication, replies, quotes, editing, and deletion, including lock and slow-mode checks, notifications, and discussion-preserving cleanup; routes retain authentication and request parsing.
- `GalleryManager` owns gallery detail projections, publishing, description edits, and deletion, including settings checks, image ownership, discussion-preserving authorization, and cleanup.
- `LinkManager` owns Link detail projections, creation, editing, and deletion; creation coordinates publishing settings, topic blocks and cooldowns, and best-effort previews, while deletion preserves discussion and cleans unused topics.
- `RecordingManager` owns recording detail projections, publication, edits, and deletion, including audio asset validation and refund or cleanup behavior.
- `DraftManager` owns listing, owner-scoped detail reads, creation, updates, and deletion for Post, Link, Thread, Gallery, and Recording drafts; it validates type-specific fields and image/audio references while draft routes retain authentication and request parsing.
- `UserManager` owns the public-profile projection and active-membership badge orchestration, authenticated profile membership-tier projection, username availability, profile updates, username-change cooldown audit records, and administrative role changes; profile and role routes retain authentication and request validation.
- `RegistrationManager` validates registration input before referral checks and account creation. `UserManager.create` persists the validated input and verifies and redeems the invitation within the account-creation transaction.
- `FeedbackManager` owns submission policy, listing and persistence, and dismissal; feedback routes retain optional authentication, request parsing, and administrative access checks.
- `AccountManager` owns account-detail reads, confirmation-token persistence and email confirmation, plus password-reset creation, validation, and completion; routes retain authentication, rate limiting, and request validation.
- `MediaManager` owns image and owner-scoped audio detail reads, image and audio upload transactions, token deductions, staged-asset deletion/refunds, and file persistence; upload routes retain authentication, request parsing, and media validation.
- `EngagementManager` owns user and content awards, vote mutations, user saves, and user-to-user follow graph reads and mutations. `ContentManager` owns shared content actions such as saving, archiving, visits, and application-pin creation and administration.
- `TopicManager` owns topic availability and moderator-assigned topic lists, topic detail and moderator-profile projections, related-topic results, settings updates, following, follower listing, followed-topic projections, and topic-scoped pin workflows, keeping topic blocks, profile visibility, and scoped authorization checks with their database operations.
- `ModerationManager` owns moderator audit-log reads, topic moderator-request creation, queue visibility, approval/denial decisions, and reconciliation, including settings lookups, role/assignment updates, and notifications.
- `NotificationManager` owns notification creation and delivery as well as recipient inbox listing and viewed-state updates; inbox routes retain authentication, query validation, and pagination setup.
- `PublicationManager` owns administrator-only creation, reads, and contributor management for the single server publication, assigning its creating administrator as the initial owner and managing contributor author roles. It also provides the public identity and content-to-publication projections. Creation and contributor changes are gated by `publications.enabled`; disabling the setting preserves existing content and member access.
- `PublicationAccessManager` owns entitlement evaluation, redaction, and private/no-store caching for access-varying reads across post, link, gallery, and recording details, feeds, pins, and search. Community threads are not publication content. It preserves public discovery metadata, redacts type-specific content and protected media, protects comments and attached images/audio, and delegates verified membership-tier evaluation to `SubscriptionManager`; profile tier data is for client-side prompt display only.
- `ReportManager` owns report submission, global and moderator queue reads, topic-scoped queue reads, decisions, appeals, and topic removals; routes retain access guards and input parsing.

#### Payment Component Ownership

See [Payments](Payments.md) for provider setup, operational policies, and sandbox testing.

- Keep payment classes and utilities together in `server/utils/payments/`:
  - `CheckoutManager` owns Checkout reads and lifecycle persistence, including selection of complete Checkouts with pending token items. It inserts checkout-coupled provider events in the same transaction; the schema-owned `checkoutStatusHistory` event records status changes.
  - `PaymentEventManager` owns standalone verified-event persistence, duplicate-delivery lookup, and independent checkout/invoice event-history queries.
  - `PaymentHistoryManager` owns administrative reads of the `paymentHistory` audit log; these entries are not canonical Checkout, invoice, or membership state.
  - `PaymentService` resolves the provider, validates the installation-level provider lock, and orchestrates Checkout creation, retries, verified webhooks, token-credit retries, and local recovery. It combines manager-prepared Checkout requests with the configured currency and coordinates provider calls with `CheckoutManager`, while domain managers own persistence and fulfillment. For token-credit retries, it selects eligible Checkouts through `CheckoutManager` and delegates fulfillment to `ProductManager`. It can request Checkout expiration; local status and membership reservations change only after a verified expiration event. Stripe SDK calls and credentials stay in the provider adapter.
  - `RefundManager` owns local refunds, provider-originated adjustments, and their admin review and resolution. `CancellationManager` owns app- and provider-originated cancellations. Both expose unresolved operations for `PaymentService`, which records admin-verified outcomes and can request membership cancellation after a confirmed invoice refund.
  - `NUXT_PAYMENTS_PROVIDER` selects the provider through `runtimeConfig.payments.provider`; Stripe is the only supported provider. Startup stores the initial selection in `appSettings.payments.provider` and rejects later mismatches. Settings APIs do not expose the lock, and payment records store provider-issued IDs rather than a provider selector.
  - Workflow managers receive only payment currency where needed; shared payment contracts do not expose Nitro runtime configuration or provider credentials.
  - `ProductManager` owns the versioned Product catalog, token-package validation and Checkout preparation, wallet-capacity checks, and exactly-once token fulfillment with item status and audit updates in one transaction.
  - `SubscriptionManager` owns server-wide tier administration, membership offer validation and Checkout preparation, subscription and invoice reads and atomic persistence, and active membership tier evaluation for profiles and publication access. Membership Product configuration references a tier through `fulfillment.tier`; publication content redaction remains a separate workflow.

#### Provider, Webhook, And Recovery Controls

- Administrator routes manage draft, active, and archived products. Active token and membership offers come from that catalog; unsupported product types remain unavailable for checkout.
- `StripePaymentProvider` owns Stripe requests, validation, idempotency, resource correlation, and event verification. It maps provider data to domain actions and resources and retains the raw event envelope for audit.
- Treat Stripe webhook deliveries as at-least-once and unordered: thin events are resolved against the latest provider resource, event IDs deduplicate deliveries, and payment-operation/resource identity protects business effects across distinct events. The current webhook route processes inline; any future asynchronous path must durably persist the verified event before acknowledging it.
- Stripe Refunds are asynchronous. Only `succeeded` completes a refund; keep `pending` and `requires_action` unresolved, and preserve `failed` and `canceled` as distinct terminal states. Persist provider IDs and failure evidence. Reconcile uncertain requests with the original operation key or provider resource before retrying; Stripe API v1 keys are not a permanent recovery ledger.
- `SettingsManager` checks new token and membership Checkout capabilities before persistence. The admin settings route and token, membership, and retry Checkout paths also require a locally valid Stripe test key, webhook secret, public base URL, provider selection, and currency; these checks do not contact Stripe or prove the credentials are accepted. Membership Checkout requires Store and subscriptions, not token use; paid invoices record skipped stipends while token use is disabled. Because capability checks and Checkout creation are separate, settings can change between them.
- `SettingsManager.update` checks outstanding Checkouts in the settings transaction. An open or creating token Checkout, or a completed token Checkout with a pending credit, blocks turning tokens off. Existing balances are kept and do not block the change. The subscription guard still checks reservations, completed membership Checkouts not yet linked to a membership, and nonterminal memberships. A rejected update saves none of the submitted settings.
- Store, product sales, and Checkout can be disabled independently subject to the Store dependency. Recovery Checkouts bypass new-sales gates. Referral claims and settings writes are transactional and retry conflicts against current state.
- Server utilities should expose only the fields and functions needed by callers; keep internal state and intermediate checks private.

### 12.3 Change Impact Map

If you change auth/session:
- Update `server/utils/auth.ts`
- Validate `app/utils/session.ts`
- Re-check role guards across relevant `app/pages/**` and `server/api/**`

If you change data entities:
- Update `shared/types/index.ts`
- Update `server/assets/schema.surql`
- Add a versioned migration in `server/assets/migrations/` when needed
- Validate all API handlers using those records

If you change settings behavior:
- Update settings APIs under `server/api/settings/**` or `server/api/admin/settings/**`
- Update `server/utils/repos/SettingsManager.ts`
- Update `app/utils/settings.ts` and admin settings pages

If you change media:
- Update upload handlers, processing utilities, and CDN routes together
- Validate token/permission implications

### 12.4 Expected Review Checklist

Before merging architectural changes:
1. Is auth/role enforcement still correct?
2. Are schema and shared types still synchronized?
3. Are startup migrations still idempotent and safe?
4. Are CSR/SSR assumptions still correct for changed routes?
5. Are failure paths clear and logged?
6. Did docs in `docs/` stay consistent with implementation?

## 13. Known Gaps

The CI/API/browser test infrastructure, moderation/audit baseline, health checks, backup runbook, and API inventory have been delivered. Their existence is not proof that every current workflow or deployment has passed release acceptance.

The [Roadmap](Roadmap.md) summarizes the remaining milestones:
- Close known media cleanup/category and confirmation-email abuse gaps.
- Finish consistent personal filtering, bounded discovery/inbox queries, and account-dependent request isolation.
- Align mutation/projection types, validation/error contracts, and complex domain workflow boundaries; polish core loading, retry, and edit behavior.
- Complete reproducible candidate testing, independent Linux installation, upgrade/recovery, and live SMTP/onboarding checks before claiming the corresponding workflows are verified.
- Publish verifiable release downloads, demonstrate supported capabilities reliably, and document practical hosting and support limits.
- Keep unfinished optional content types, advanced authoring, realtime delivery, and funding explicitly separate from the narrower pilot offering.

When adding features:
- Prefer incremental hardening over broad surface expansion.
- Prioritize backward-compatible data and API changes.

## 14. Practical Onboarding Path

Recommended order for new contributors:
1. Read `docs/Contributing.md`
2. Read this document (`docs/Architecture.md`)
3. Inspect `nuxt.config.ts` and `shared/types/index.ts`
4. Trace one end-to-end flow:
   - UI page in `app/pages/**`
   - API endpoint in `server/api/**`
   - Query logic in `server/utils/repos/DatabaseQuery.ts`
   - Schema fields in `server/assets/schema.surql`
5. Make smallest safe change first, then expand.

## 15. Glossary

- Nitro: Nuxt server runtime used for API and server middleware/plugins.
- SurrealQL: query language used by SurrealDB.
- Record ID: Surreal identifier in `table:id` shape.
- CSR-only route: route rendered client-side only (no SSR) per Nuxt route rules.
- Default account: required first account generated from `DEFAULT_USER_*` values when the account table is empty.

---

Update this document in the same pull request as any architecture change.
