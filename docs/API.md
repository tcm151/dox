# API Inventory

Inventory of feature handlers under `server/api/`. Every feature handler has a route entry; the generic catch-all fallback is documented separately. Paths use `:name` for dynamic segments; `{a,b}` abbreviates endpoints only when their method and access rules match. Methods show the intended client verb, not every verb a generic handler may accept.

Route tables summarize method, path, access, and purpose. Workflow notes explain how related routes fit together. Check the handlers and tests for request fields, responses, and errors.

## Navigation

| Domain | Coverage |
| --- | --- |
| [Identity and Sessions](#identity-and-sessions) | Health, private access, SSR sessions, registration, login, profile settings, sessions, and notifications |
| [Notifications and Inbox](#notifications-and-inbox) | Notification listing and viewed-state actions |
| [Discovery and Feeds](#discovery-and-feeds) | Global, topic, and user feeds; topic and user profiles |
| [Content and Discussions](#content-and-discussions) | Post/thread reads and lifecycle, editor drafts, comments, and replies |
| [Media](#media) | Image/audio upload and gallery/image lifecycle |
| [Moderation](#moderation) | Report queues and decisions, topic-scoped actions, and conversation controls |
| [Engagement](#engagement) | Vote state and user relationships |
| [Administration and Curation](#administration-and-curation) | Privileged roles, application pins, and content curation |
| [Platform Settings](#platform-settings) | Public settings reads and privileged application-settings updates |
| [Store Purchases](#store-purchases) | Token and subscription checkout, purchase history, and verified fulfillment |
| [Payment Webhooks](#payment-webhooks) | Provider-signed event verification, checkout status, and provider-originated reversal review |
| [Developer Operations](#developer-operations) | Database maintenance and diagnostics |
| [Feedback and Support](#feedback-and-support) | Feedback submission and review |
| [Route Fallback](#route-fallback) | Handling for unmatched API paths |

## Identity and Sessions

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | [`/api/health`](#health) | Public; no authentication | Reports application readiness and database health. |
| `POST` | `/api/user/register` | Public; mode-dependent | Creates an account in public mode; restricted modes require a valid invitation, while request mode rejects uninvited signup. Successful registration also issues the SSR session cookie. |
| `POST` | `/api/registration/request` | Public; request mode only | Submits an email address and optional message for admin review. |
| `POST` | `/api/registration/validate` | Public; invitation token required | Validates an active invitation before registration and returns its bound email address. |
| `POST` | [`/api/profile/login`](#login) | Public; credentials required | Authenticates credentials, creates an access session, and issues the SSR session cookie. |
| `POST` | `/api/profile` | Authenticated | Returns the signed-in profile, including followed and moderated topic IDs and the active membership tier when applicable. |
| `GET` | `/api/profile/authenticate` | Authenticated | Resolves the bearer token to the signed-in profile, including the active membership tier when applicable, and synchronizes the SSR session cookie. |
| `POST` | [`/api/profile/logout`](#private-access-and-ssr-session) | Authenticated | Signs out and can invalidate the current session. |
| `GET` | `/api/profile/account` | Authenticated | Returns the current account details. |
| `POST` | `/api/profile/update` | Authenticated | Updates the caller's username, link, and profile description. |
| `PUT` | `/api/profile/photo` | Authenticated | Sets the caller's public photo from `{ photo: "media:..." }` (own active upload linked to this profile). Deletes and refunds the replaced upload; returns `409` if the refund would exceed the token balance limit. Returns `true` on success. |
| `POST` | `/api/profile/photo/clear` | Authenticated | Unlinks the photo without deleting the image. No body; returns `true`. |
| `POST` | `/api/profile/username-taken` | Authenticated | Checks whether another account uses the username. |
| `GET` | [`/api/profile/settings`](#profile-preferences) | Authenticated | Returns the caller's saved settings. |
| `PUT` | [`/api/profile/settings/update`](#profile-preferences) | Authenticated | Replaces the caller's editable preferences without changing their mutes or blocks. |
| `GET` | `/api/profile/filters` | Authenticated | Lists the caller's muted and blocked users and topics. |
| `POST` | `/api/profile/filters/{mute,unmute,block,unblock}` | Authenticated | Adds or removes one user or topic from the caller's filters. |
| `POST` | [`/api/profile/password/reset`](#password-reset) | Public | Requests a password reset email without disclosing whether the account exists. |
| `POST` | `/api/profile/password/reset/email` | Public; reset token required | Returns the account email for a valid reset token to populate the read-only reset form. |
| `POST` | [`/api/profile/password/confirm`](#password-reset) | Public; reset token required | Sets a new password and invalidates the account's existing sessions. |
| `POST` | [`/api/profile/confirm/send`](#request-confirmation-email) | Authenticated; email required | Requests an account confirmation link, subject to resend limits. |
| `POST` | `/api/profile/confirm` | Public; account-confirmation token required | Confirms the account email. |
| `POST` | `/api/profile/sessions/invalidate` | Authenticated | Invalidates other sessions while preserving the current session. |
| `POST` | [`/api/profile/account/{delete,wipe}`](#account-deletion) | Authenticated; password and username confirmation | Deletes the account, retaining or removing eligible authored content. |
| `GET` | `/api/profile/membership` | Authenticated | Returns the caller's current membership. |
| `POST` | `/api/profile/membership/{cancel,refund}` | Authenticated | Cancels or refunds the caller's current membership using server-resolved records. |

`POST /api/profile/update` accepts an omitted or empty `description`. A submitted description is limited to 256 UTF-16 code units; an over-limit update returns `400` without changing the saved description.

### Registration

- `admin.registration.mode` is `public`, `request`, or `invite`; new installations default to `public`.
- `POST /api/user/register` accepts only `{ email, username, password, referral?, registration? }`. Request and invite modes require an invitation; uninvited signup in request mode returns `403`.
- `POST /api/registration/validate` accepts only `{ registration }` with the bare code from the invitation link. It returns `{ email }` for an active invitation, `400` for invalid input, or `404` if the invitation is unavailable. The registration form locks the email to that address.
- Account creation verifies and redeems the invitation in one transaction. Invalid, expired, revoked, used, or wrong-email codes return `400`.
- `POST /api/registration/request` accepts only `{ email, message? }`. It returns `204` on success, `400` for invalid input, `403` outside request mode, and `409` if that email already has a pending request.
- Successful account registration sets the HttpOnly SSR session cookie for the newly created session; a registration request does not authenticate the requester or set a cookie.
- `admin.registration.inviteExpiry` accepts a SurrealDB duration such as `30d`, or an empty string for no expiry. Changes apply only to future invitations.
- Source: [registration route](../server/api/user/register.ts), [request route](../server/api/registration/request.ts), [validation route](../server/api/registration/validate.ts), [registration manager](../server/utils/repos/RegistrationManager.ts), [user manager](../server/utils/repos/UserManager.ts).
- Tests: [registration tests](../tests/sequential/02-registration.server.test.ts), [settings tests](../tests/sequential/18-settings.server.test.ts), [migration tests](../tests/sequential/01-migrations.server.test.ts).

### Health

- Request: none.
- Response: `200` readiness report; the app and database report `ready`. Fields: `app`, `database`, `version`, `failureReason`, `timeStarted`, `lastChecked`, and `uptime`.
- Errors: `503` if startup is incomplete or failed, or the database readiness query failed. The same report shape is returned; `failureReason` may contain a redacted diagnostic.
- Side effects: none; when the app is ready, the handler runs a lightweight database readiness query.
- Source: [handler](../server/api/health.ts), [health report](../server/utils/health.ts).
- Tests: [health API tests](../tests/sequential/00-environment.setup.test.ts), [migration readiness tests](../tests/sequential/01-migrations.server.test.ts).

### Login

- Method: `POST /api/profile/login` through `useApi`; the generic handler also accepts `GET`, which one current authentication test uses.
- Access: no existing session is required; credentials are supplied in the `Authorization` header.
- Request: `Authorization` contains base64-encoded `username:password`; no body.
- Response: `200` returns `{ user, tokens: { access } }`. The `user` matches the `Profile` returned by `/api/profile` and `/api/profile/authenticate`: `topics` is `{ following: string[], moderates: string[] }` of record IDs, and `membership` contains the active tier's `name`, numeric `tier` level, and `status: "active"` when applicable. `moderates` reports assignments, not permission to moderate. Public user responses still use an array of followed topic IDs.
- Errors: `401` if credentials cannot be authenticated; `500` for an unexpected database failure.
- Side effects: creates a session and associates the account with the request.
- Source: [route](../server/api/profile/login.ts), [authentication](../server/utils/auth.ts).
- Tests: [account and authentication tests](../tests/parallel/account.server.test.ts).

### Private Access and SSR Session

- The independent `admin.access.private` setting restricts community pages and content APIs without changing the configured registration mode; it defaults to `false`.
- For server-rendered pages, the `cf_session` HttpOnly cookie is validated through `SessionManager` and attached to the request context. Anonymous requests to protected pages receive a `302` redirect to `/access?returnTo=...`; the return path is constrained to a same-site path and falls back to `/feed/home` if unsafe.
- Public page exceptions are `/access`, `/about`, `/contact`, `/register`, `/profile/confirm`, `/profile/reset-password`, and `/unavailable`; `/profile` is also public when it carries an account-confirmation query. Static app assets remain available. The public informational pages are not required to be linked from the Access page.
- When private access is enabled, non-exempt API routes require the existing `Authorization` bearer token. The SSR cookie is not accepted as a general API credential. Middleware exceptions for health, login/profile authentication, account confirmation, registration, password recovery, public settings, username availability, and Stripe webhooks bypass only the private-site gate; each route still enforces its own authentication and validation rules.
- Private `/cdn/*` media requests accept a valid session cookie or the existing bearer token. Invalid, expired, or invalidated cookies are cleared and cannot restore a session.
- Login, successful registration, and bearer-authenticated `/api/profile/authenticate` set or synchronize the cookie. Logout accepts only `{ clear: boolean }`; `true` invalidates the supplied session. Logout clears the cookie only when it matches the supplied session. The cookie is `SameSite=Lax`, `Secure` in production, scoped to `/`, and cannot outlive the server-validated session.
- Session age is measured from sign-in, not from the last request. Authentication and login cleanup use `admin.accounts.sessionDuration` from the saved site settings. Existing sessions use the new limit on their next authentication check. A browser cookie that has already expired needs to be issued again through bearer authentication or sign-in.
- Authenticated SSR pages and protected API/media responses use private, non-shared caching. Only the session identity (`id`, `name`, `roles`, and `traits`) is hydrated; profile membership tiers and session tokens are kept in client session storage, and cookie values are not serialized into the page.
- Source: [private-access middleware](../server/middleware/privateAccess.ts), [cookie helper](../server/utils/cookie.ts), [authentication](../server/utils/auth.ts), [safe return paths](../shared/utils/returnTo.ts).
- Tests: [private-access server tests](../tests/sequential/36-private-access.server.test.ts), [private-access browser tests](../tests/sequential/37-private-access.browser.test.ts).

### Password Reset

#### Load Reset Email

- Method: `POST /api/profile/password/reset/email`.
- Access: public; requires a valid, unused reset token.
- Request: only `{ id }`, using the bare reset token ID from the link.
- Response: `200` returns `{ email }` for the account associated with the reset token.
- Errors: `400` for an invalid body, invalid token, or unavailable account; `409` if the token was used; `410` if the reset period expired.
- Side effects: none. Responses use `Cache-Control: no-store`; the token is required to retrieve the email for the locked reset form.

#### Request Reset Link

- Method: `POST /api/profile/password/reset`.
- Access: public; no existing session is required.
- Request: only `{ id }`, containing a nonblank username or email string.
- Response: `200` returns the same generic `{ message }` whether or not an account matches.
- Errors: `400` for an invalid body.
- Side effects: for a matching account, creates a reset token and attempts to email a link. Request errors are logged server-side; the response remains generic and is delayed to at least one second to reduce account enumeration.

#### Set New Password

- Method: `POST /api/profile/password/confirm`.
- Access: public; requires a valid, unused reset token.
- Request: only `{ id, email, password }`. Use the bare reset token ID from the link.
- Response: completes without a body on success.
- Errors: `400` for unknown fields, invalid email/password, a missing or invalid token, or an email mismatch; `409` if the token was used; `410` if it expired; `500` for an unexpected database failure.
- Side effects: transactionally updates the password hash, marks the token used, and invalidates the account's existing sessions. Reset tokens expire after 15 minutes.
- Source: [reset request](../server/api/profile/password/reset.ts), [confirmation](../server/api/profile/password/confirm.ts), [account manager](../server/utils/repos/AccountManager.ts), [token schema](../server/assets/schema.surql).
- Tests: [account API tests](../tests/parallel/account.server.test.ts) and [account email browser tests](../tests/parallel/account-email.browser.test.ts).

### Account Email Confirmation

#### Request Confirmation Email

- Method: `POST /api/profile/confirm/send`.
- Access: authenticated; the account must have an email address and must not already be confirmed.
- Response: `200` when the configured SMTP transport accepts the message.
- Errors: `401` if the request is unauthenticated or the account has no usable email; `409` if the account is already confirmed; `429` when resend limits are exceeded (one per account per minute, three per normalized recipient per hour, and five per trusted client per minute); `503` if SMTP fails. `429` and `503` include `Retry-After`; SMTP failure leaves the cooldown and token in place.
- Side effects: reuses an unused, unexpired confirmation token and refreshes its 15-minute expiry, or creates one if none exists. Rate limits are applied before token or email work.
- Source: [route](../server/api/profile/confirm/send.ts), [account manager](../server/utils/repos/AccountManager.ts), [rate limiter](../server/utils/repos/RateLimiter.ts).
- Tests: [account and confirmation API tests](../tests/parallel/account.server.test.ts).

#### Confirm Account

- Method: `POST /api/profile/confirm`.
- Access: public; account-confirmation token required.
- Request: only `{ id }`, using the full `accountConfirmation` record ID.
- Response: completes without a body on success.
- Errors: `400` for an invalid body or a malformed, wrong-table, missing, or accountless token; `409` if the token was used; `410` if it expired.
- Side effects: transactionally grants the `confirmed` trait to the linked account's user and marks the token used.
- Source: [route](../server/api/profile/confirm/index.ts), [token schema](../server/assets/schema.surql).
- Tests: [account and confirmation API tests](../tests/parallel/account.server.test.ts).

### Account Deletion

- Methods: `POST /api/profile/account/delete` retains published content; `POST /api/profile/account/wipe` removes or redacts eligible authored content.
- Access: authenticated user.
- Request: only `{ password, confirmation }`, both strings; `confirmation` must exactly match the username.
- Response: `204` when account removal completes; no body.
- Errors: `400` for an invalid body or a username confirmation mismatch; `403` for an incorrect password; `404` if the account does not exist; `409` if payment activity is unresolved. A `409` leaves the account and payment records unchanged.
- Shared effects: removes the account, sessions, private settings, drafts, and account-linked private records. Retained authorship and moderation attribution are reassigned to `user:deleted`; historical votes are not rewritten.
- Payment effects: blocks removal while a checkout, membership, invoice benefit, or payment adjustment is unresolved. Once resolved, checkout ownership is reassigned to `user:deleted`; payment evidence and its record links are retained, and deleted-user actor references are unset.
- Delete behavior: retains published content and media under `user:deleted`.
- Wipe behavior: removes unreferenced submissions; content required by replies, quotes, or comments is redacted in place to preserve discussion references. This includes recordings with remaining comments. Unused media is queued for cleanup.
- Source: [delete route](../server/api/profile/account/delete.ts), [wipe route](../server/api/profile/account/wipe.ts), [account manager](../server/utils/repos/AccountManager.ts).
- Tests: [account tests](../tests/parallel/account.server.test.ts) cover password rejection, retained content, wipe behavior, unresolved-payment blockers, and retention of resolved payment history.

### Profile Preferences

- Request: updates accept only `{ notifications, feed, comments, privacy, ui, content: { visibility } }`. Use the filter routes below for mutes and blocks.
- Choices: `feed.type` is `popular` (default), `following`, or `mutuals`. `feed.sort` and `comments.sort` are `new`, `hot` (default), or `top`. `privacy.profile` is `public` (default), `members`, or `private`.
- Color mode: `ui.colorMode` is `default`, `light`, or `dark`. `default` follows the site mode. Overrides apply only when the site allows mode switching.
- Response: reads and updates return the full saved settings.
- Errors: `400` for invalid or unknown fields, with paths such as `feed.sort`.
- Source: [settings routes](../server/api/profile/settings/), [user settings manager](../server/utils/repos/UserSettingsManager.ts).
- Tests: [settings API tests](../tests/sequential/18-settings.server.test.ts).

### Content Filters

- Methods: `GET /api/profile/filters` lists filters; `POST /api/profile/filters/mute`, `/unmute`, `/block`, and `/unblock` manage one target.
- Access: authenticated user.
- Request: action bodies contain only `{ target }`, where `target` is a `user:` or `topic:` record ID.
- Response: `200` returns `{ muted, blocked }`, each containing user and topic targets; actions return `true`.
- Errors: `400` for a missing or non-object body, a malformed or unsupported target, muting/blocking yourself, or blocking `user:deleted`; `404` if the target does not exist.
- Side effects: blocking a user removes follows in both directions and prevents following, discussing, awarding, or claiming referrals with that user. Blocking a topic removes the caller's follow and prevents following or publishing content to it, and prevents awarding content associated with it. Unblocking does not restore follows. Mutes and blocks remain independent.
- Source: [filter routes](../server/api/profile/filters/), [settings manager](../server/utils/repos/UserSettingsManager.ts).
- Tests: [content-filter API tests](../tests/parallel/filters.server.test.ts).

## Notifications and Inbox

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/profile/notifications?dismissed=&pageSize=&offset=` | Authenticated | Returns a page of the caller's notifications; `dismissed=false` filters to unread. |
| `POST` | `/api/profile/notifications/dismiss` | Authenticated | Marks the caller's unread notifications as viewed. |
| `POST` | `/api/profile/notifications/:id/dismiss` | Authenticated | Marks one of the caller's notifications as viewed. |
| `GET` | `/api/profile/alert` | Authenticated | Lists the caller's alert targets with their display names when available. |
| `POST` | `/api/profile/alert/add` | Authenticated; must follow user and topic targets | Enables alerts for a user, topic, or active publication. |
| `POST` | `/api/profile/alert/remove` | Authenticated | Removes one of the caller's alerts. |

### Notification Inbox

- Access: authenticated user; list results are scoped to the current recipient.
- Request: `dismissed` must be `"true"` or `"false"`; `false` returns unread notifications and `true` includes all. Pagination follows the feed contract: `pageSize` defaults to 20 and is clamped to 1-50; `offset` defaults to 0 and is capped at 5,000,000.
- Response: `200` returns `{ items, pageSize, offset, more, total }`; items are ordered by notification time and ID, and `total` counts matches.
- Errors: `400` if `dismissed` is missing or invalid; `404` if a single-item dismiss targets a missing or non-owned notification.
- Side effects: dismiss actions mark notifications as viewed; they do not delete them. A single-item action only updates the caller's notification.
- Context links using `comment:id` redirect to the comment anchor on its post, link, or gallery discussion.
- Notification creation and email-queue failures are logged and do not change the originating action response after it commits.
- Source: [list handler](../server/api/profile/notifications/index.ts), [dismiss all](../server/api/profile/notifications/dismiss.ts), [dismiss one](../server/api/profile/notifications/[id]/dismiss.ts).
- Tests: [notification workflow tests](../tests/sequential/07-notifications.server.test.ts), [link comment routing](../tests/parallel/links.server.test.ts), [inbox browser tests](../tests/sequential/20-account.browser.test.ts), and [thread tests](../tests/sequential/19-threads.server.test.ts).

### Post Alerts

- Following or saving a target does not enable alerts. Readers can opt in for followed users and topics or directly for an active publication, and remove alerts in the inbox. Unfollowing or blocking removes the affected alerts, but another target can still match.
- After a post publishes, alerts match its author, assigned topics, and actual publication. Overlapping matches are deduplicated per reader. In-app and email preferences apply independently; opted-in emails go through the scheduled spool.
- Alert emails link to the post. Public posts include a short plain-text excerpt, which can contain the full text of a short post. Paid posts include only the public excerpt or a membership prompt; the link does not grant access. Archiving does not cancel already-queued emails.

## Discovery and Feeds

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | [`/api/feed/popular`](#feed-pagination) | Public | Returns a paginated aggregate feed when `feeds.discover` is enabled. |
| `GET` | [`/api/feed/following`](#feed-pagination) | Authenticated | Returns followed content when `feeds.discover` is enabled. |
| `GET` | [`/api/feed/mutuals`](#feed-pagination) | Authenticated | Returns content by users who follow the viewer and whom the viewer follows, when `feeds.discover` is enabled. |
| `GET` | `/api/feed/pinned` | Public | Returns active application-wide pins when `feeds.discover` is enabled; gated publication content is redacted for viewers without access. |
| `GET` | [`/api/feed/search?text=&type=&topic=&user=&from=&to=&pageSize=&offset=`](#feed-search) | Public | Searches active posts, threads, galleries, links, and comments when `feeds.search` is enabled; gated publication content and comments under inaccessible gated content are excluded for viewers without access. |
| `GET` | `/api/feed/topics?sortBy=&pageSize=&offset=` | Public | Returns a sorted page of topic previews when `feeds.topics` is enabled. |
| `GET` | `/api/feed` | Authenticated | Lists the caller's saved feeds and followed public feeds when `feeds.saved` is enabled. |
| `GET` | `/api/feed/discover?pageSize=&offset=` | Public | Lists public saved feeds when `feeds.saved` is enabled. |
| `POST` | `/api/feed/add` | Authenticated | Creates a saved feed definition for the caller when `feeds.saved` is enabled. |
| `GET` | `/api/feed/:id` | Public or owner | Returns a public feed definition, or the caller's own private feed, when `feeds.saved` is enabled. |
| `GET` | `/api/feed/:id/items?sortBy=&pageSize=&offset=` | Public or owner | Returns matching content for a public feed or the caller's own private feed when `feeds.saved` is enabled. |
| `POST` | `/api/feed/:id/follow` | Authenticated | Follows a public saved feed when `feeds.saved` is enabled. |
| `POST` | `/api/feed/:id/unfollow` | Authenticated | Removes the caller's follow when `feeds.saved` is enabled. |
| `POST` | `/api/feed/:id/update` | Authenticated | Replaces the caller-owned definition's editable fields when `feeds.saved` is enabled. |
| `POST` | `/api/feed/:id/delete` | Authenticated | Deletes the caller-owned definition when `feeds.saved` is enabled. |
| `GET` | `/api/trending/topics` | Public | Returns the five topics with the most recent post activity. |
| `GET` | `/api/trending/users` | Public | Returns the five highest-scoring users. |
| `GET` | `/api/settings/:id` | Public | Returns application settings for the requested ID. |
| `GET` | `/api/topic` | Public | Lists topics ordered by score, independent of the dedicated Topics feed setting. |
| `GET` | `/api/topic/available` | Public | Lists active topics available for selection, independent of the dedicated Topics feed setting. |
| `GET` | `/api/topic/:topic` | Public | Returns the topic profile, including its photo if set, and related gallery data. |
| `GET` | `/api/topic/:topic/feed?sortBy=&pageSize=&offset=` | Public | Returns a page of active posts, top-level threads, and galleries for a topic. |
| `GET` | `/api/topic/:topic/followers` | Public | Lists users following a topic. |
| `GET` | `/api/topic/:topic/pins` | Public | Lists active pins for a topic; each pin's `topic` is a record ID. |
| `GET` | `/api/topic/:topic/related-topics` | Public | Lists topics related through shared content. |
| `GET` | `/api/topic/:topic/visit` | Public | Increments and returns the topic visit counter. |
| `GET` | `/api/user` | Public | Lists user profiles visible to the current viewer; anonymous viewers see public profiles. |
| `GET` | [`/api/user/:id`](#user-profiles) | Public | Returns the public photo and profile details allowed by the audience setting. |
| `GET` | `/api/user/:id/feed?sortBy=&pageSize=&offset=` | Public | Returns a page of the user's active posts, top-level threads, and galleries only when their profile is visible to the viewer. |
| `GET` | `/api/user/:id/{followers,following,topics}` | Public | Lists a user's followers, followed users, or followed topics only when their profile is visible to the viewer. |
| `GET` | `/api/user/:id/visit` | Public | Increments and returns the profile visit counter. |

### User Profiles

- Method: `GET /api/user/:id`.
- Access: public; profile audience settings may limit controlled details to members or the owner.
- Response: includes `visible` and, if set, `photo` even when `visible` is `false`. Includes `membership: { status: "active" }` only for visible profiles with a verified active membership.
- Side effects: none. The membership badge omits payment details and is not shown for other lifecycle states. It respects the existing profile audience setting, including for private profiles.
- Source: [user profile route](../server/api/user/[id]/index.ts), [user manager](../server/utils/repos/UserManager.ts), [profile audience check](../server/utils/repos/UserSettingsManager.ts), and [subscription manager](../server/utils/payments/SubscriptionManager.ts).
- Tests: [Stripe server tests](../tests/parallel/stripe.server.test.ts) cover active and expired membership visibility and profile-audience privacy.

### Saved Feed Definitions

- Methods: `GET /api/feed`, `GET /api/feed/discover`, `POST /api/feed/add`, `GET /api/feed/:id`, `POST /api/feed/:id/{follow,unfollow,update,delete}`.
- Access: All routes require `feeds.saved`. `GET /api/feed` is authenticated and returns the caller's own feeds plus public feeds they follow. `GET /api/feed/discover` is public and lists all public feeds. Public definitions can be read by anyone; private definitions can only be read by their owner. Update and delete are owner-only. Followers have read-only access. The `feeds.discover` setting applies to the Home feeds, not saved feeds.
- Request (create/update): `{ name, description, users, topics, types, mode, sort, visibility }`. `name` and `description` must contain non-whitespace text and are trimmed before storage. `description` accepts Markdown and is limited to 256 UTF-16 code units before trimming. `users` and `topics` are arrays of existing record IDs; at least one of `users`, `topics`, or `types` must be nonempty. `types` accepts `post`, `link`, `thread`, or `gallery`; `mode` accepts `any` or `all`; `sort` accepts `new`, `hot`, or `top`. The API requires `visibility` to be `private` or `public`; the feed builder defaults to `private`. Updates replace all editable fields.
- Errors: `400` for unknown fields or invalid values; `404` when the feature is disabled; `409` for duplicate names owned by the same user.
- Following: `POST /api/feed/:id/follow` requires authentication and succeeds only for a public feed; following is idempotent. `POST /api/feed/:id/unfollow` removes the caller's follow, including a retained follow while a feed is private. A private feed is hidden from the public directory and followed-feed list until it becomes public again. Deleting a feed removes it from followers' saved-feed lists.
- Response: `200` lists return `Feed[]` or a paginated `{ items, pageSize, offset, more }`; create, read, and update return one `Feed`; follow, unfollow, and delete return `true`. Responses include the author as `{ id, name, roles }`, visibility, and follower record IDs; clients derive counts and the viewer's follow state from that array. Selected users are `{ id, name }`.
- Source: [FeedManager](../server/utils/repos/FeedManager.ts) and [feed routes](../server/api/feed).
- Tests: [saved feed server tests](../tests/parallel/saved-feeds.server.test.ts) cover authentication, ownership, public access, discovery, follow/unfollow, privacy transitions, create/update/delete, duplicate names, description bounds, validation, Any/All matching, and pagination.

### Saved Feed Items

- Method: `GET /api/feed/:id/items?sortBy=&pageSize=&offset=`.
- Access: Public for public feeds, or the owner for a private feed, when `feeds.saved` is enabled.
- Errors: `404` when the feature is disabled, the requested private feed is not visible to the caller, or the definition is missing.
- Query: `sortBy` accepts `new`, `hot`, or `top`, defaulting to the saved definition's sort. `pageSize` defaults to 20 and is clamped to 1-50; `offset` defaults to 0 and is clamped to 0-5,000,000.
- Matching: Any mode matches at least one nonempty user/topic category; All mode matches every nonempty user/topic category. Selected content types are always applied in addition to the user/topic match. Multiple users, topics, or types within one category match any selected value. Empty categories are ignored. Matching active posts, links, top-level threads, and galleries are filtered by the authenticated viewer's muted or blocked users/topics and users who block them; anonymous viewers have no personal filters applied.
- Response: `200` returns `{ items, pageSize, offset, more }` with matching active content. Filters and visibility exclusions apply before pagination; selected content is hydrated afterward.
- Source: [feed-items route](../server/api/feed/%5Bid%5D/items.ts), [FeedManager](../server/utils/repos/FeedManager.ts), and [shared pagination](../server/utils/feedPagination.ts).
- Tests: [saved feed definition tests](../tests/parallel/saved-feeds.server.test.ts) cover Any/All matching, sort defaults, pagination, and owner scoping.

### Feed Pagination

- Methods: `GET /api/feed/popular`, `GET /api/feed/following`, and `GET /api/feed/mutuals`.
- Access: Popular is public. Following and Mutuals require authentication. Following includes content from followed topics or users; Mutuals includes only reciprocal follows between users and applies the viewer's personal mute and block filters. All three require `feeds.discover`.
- Errors: `404` when feed discovery is disabled.
- Query: `sortBy` accepts `new`, `hot`, or `top` and defaults to `hot`. `pageSize` defaults to 20 and is clamped to 1-50; `offset` defaults to 0 and is clamped to 0-5,000,000.
- Shorter [Hot ranking windows](#application-settings-read-and-update) favor newer content without hiding older items. Topics Hot counts recent activity instead.
- Response: `200` returns `{ items, pageSize, offset, more }`; items may contain active posts, links, top-level threads, or galleries.
- Source: [Popular](../server/api/feed/popular.ts), [Following](../server/api/feed/following.ts), [Mutuals](../server/api/feed/mutuals.ts), and [shared pagination](../server/utils/feedPagination.ts).
- Tests: [feed pagination tests](../tests/sequential/09-feeds.server.test.ts) cover shared sort modes, offsets, limits, and followed-topic filtering; [Mutuals API tests](../tests/parallel/mutuals.server.test.ts) cover reciprocal eligibility, mute filtering, ordering, pagination, and unauthenticated access; [Home browser tests](../tests/parallel/feed-home.browser.test.ts) cover the signed-out Popular fallback, and [feed switching tests](../tests/parallel/feed-switching.browser.test.ts) cover switching.

### Feed Search

- Method: `GET /api/feed/search?text=&type=&topic=&user=&from=&to=&pageSize=&offset=`.
- Access: public when `feeds.search` is enabled.
- Request: optional `text` enables ranked full-text matching. Optional `type` is `post`, `thread`, `gallery`, `link`, or `comment`; `topic` is a topic ID without the `topic:` prefix (3 to 32 ASCII letters or digits, starting with a letter); `user` is a case-insensitive partial author-name match; `from` and `to` are inclusive UTC calendar dates in `YYYY-MM-DD` form. `pageSize` defaults to 20 and is clamped to 1-50; `offset` defaults to 0 and is clamped to 0-5,000,000.
- Request behavior: missing or whitespace-only `text` disables full-text matching, so filters can search without a text query. If text and all filters are empty, the endpoint returns an empty page.
- Response: `200` returns `{ items, pageSize, offset, more }` with matching active posts, threads, galleries, links, and comments. With text, results sort by exact substring match, search score, recency, then record ID; results without an exact match or score of at least `0.5` are omitted. Without text, results sort newest first, then by record ID. Archived, quarantined, and deleted content is excluded, as are deleted comments and comments under inactive or deleted contexts. Gated publication content is redacted and comments under inaccessible gated content are excluded. Community threads are not publication content. Authenticated viewers' mute/block filters and users who block the viewer are applied before pagination; only selected results are hydrated, with search metadata.
- Errors: `400` for unknown query parameters, repeated `text`, invalid filters, or a `from` date later than `to`; `404` when feed search is disabled.
- Source: [search handler](../server/api/feed/search.ts).
- Tests: [search API tests](../tests/parallel/search.server.test.ts) cover ranking, exclusion of inactive or deleted content, filter-only queries, and optional filters.

### Discovery And Content List Pagination

- Methods: `/api/post`, `/api/thread`, `/api/link`, `/api/gallery`, `/api/feed/topics`, `/api/topic/:topic/feed`, `/api/user/:id/feed`, and `/api/publication/posts`.
- Query: `pageSize` defaults to 20 and is clamped to 1-50; `offset` defaults to 0 and is clamped to 0-5,000,000. Feed routes accept `sortBy=new|hot|top`, defaulting to `hot`.
- Response: `200` returns `{ items, pageSize, offset, more }`; `more` indicates whether another item exists.
- Topics New uses the latest active feed item timestamp, then `topic.firstUsed` newest-first, then topic ID; topics without active content sort last. Hot ranks by the number of active feed items inside `feeds.hot.recency` hours (default 24), then by latest activity, first use, and topic ID. Top sorts by topic score plus the active feed item count. Active items are posts, links, top-level threads, and galleries; archived content and thread replies are excluded. Visibility, audience, paid-publication access redaction, and personal user/topic filters apply before page selection; topic ranking hydrates only the selected page.
- Offset pages are independent reads. Content changes between requests may shift later offsets, so clients append pages and de-duplicate by record ID.
- Source: [content list handlers](../server/api/post/index.ts), [Topics feed](../server/api/feed/topics.ts), [topic feed](../server/api/topic/%5Btopic%5D/feed.ts), [user feed](../server/api/user/%5Bid%5D/feed.ts), [pagination implementation](../server/utils/feedPagination.ts).
- Tests: [feed sorting and Topics feed tests](../tests/sequential/09-feeds.server.test.ts), and [content-filter API tests](../tests/parallel/filters.server.test.ts).

## Content and Discussions

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/publication` | Public | Returns the active publication identity without owner or contributor details. |
| `GET` | `/api/publication/posts?sortBy=&pageSize=&offset=` | Public | Returns active posts associated with the publication; applies viewer filters and paid-post redaction. |
| `GET` | `/api/post?sortBy=&pageSize=&offset=` | Public | Returns active posts when `feeds.posts` is enabled; gated posts are redacted for viewers without access. Applies signed-in viewers' user/topic mute and block filters, including authors who block them. |
| `GET` | `/api/post/:id` | Public | Returns a post and its discussion; gated content is redacted for viewers without access. |
| `GET` | `/api/post/:id/visit` | Public | Increments and returns the post visit counter. |
| `GET` | `/api/link/:id` | Public | Returns a link and its discussion. |
| `GET` | `/api/link?sortBy=&pageSize=&offset=` | Public | Returns a page of active Links; applies signed-in viewers' user/topic mute and block filters, including authors who block them. Anonymous results are unchanged. Remains available when dedicated Links navigation is disabled. |
| `GET` | `/api/link/:id/visit` | Public | Increments and returns the link visit counter. |
| `POST` | `/api/link/:id/edit` | Authenticated; link author | Updates the link description. |
| `POST` | `/api/link/:id/delete` | Authenticated; author or admin | Deletes or redacts the Link while preserving its discussion. |
| `POST` | `/api/link/:id/{archive,restore,pin}` | Admin | Archives or restores a Link, or queues an application pin for review. |
| `POST` | [`/api/link/preview`](#link-preview) | Authenticated; bounded public URL fetch | Returns best-effort title, description, and image metadata for the editor. |
| `GET` | `/api/profile/drafts` | Authenticated | Lists the current user's drafts. |
| `GET` | `/api/profile/drafts/:id` | Authenticated; draft owner | Returns one of the current user's drafts for editor restoration. |
| `POST` | `/api/profile/drafts/add` | Authenticated | Creates a draft for the current user. |
| `POST` | `/api/profile/drafts/:id/{update,delete}` | Authenticated; draft owner | Updates or deletes an owned draft. |
| `POST` | [`/api/post/add`](#create-post) | Authenticated; publishing, topic-count/allowlist, image-attachment, and blocked-topic checks | Publishes a post and returns its record ID as a string. |
| `POST` | `/api/link/add` | Authenticated; resource and blocked-topic checks | Publishes a link in at least one topic and returns its ID. |
| `POST` | `/api/post/:id/edit` | Authenticated; post author | Updates the post body without changing its title. |
| `POST` | `/api/post/:id/delete` | Authenticated; author or admin | Deletes or redacts the post while preserving referenced discussion. |
| `GET` | `/api/thread?sortBy=&pageSize=&offset=` | Public | Returns active top-level threads when `feeds.threads` is enabled; applies signed-in viewers' user/topic mute and block filters, including authors who block them. Anonymous results are unchanged. |
| `GET` | `/api/thread/:id` | Public | Returns a thread, its ancestors, and reply chains, including image attachments. `replyTo` is the parent thread's record ID. |
| `GET` | `/api/thread/:id/visit` | Public | Increments and returns the thread visit counter. |
| `POST` | `/api/thread/add` | Authenticated; publishing and topic checks | Starts a thread with optional images and returns its ID. |
| `POST` | `/api/thread/:id/edit` | Authenticated; thread author | Updates the thread body and returns the edited record with reply IDs. |
| `POST` | `/api/thread/:id/delete` | Authenticated; author or admin | Deletes or redacts the thread according to its discussion links. |
| `POST` | `/api/thread/:id/quote` | Authenticated; discussion rules | Publishes a thread that quotes an existing thread and returns its ID. |
| `POST` | `/api/comment/add` | Authenticated; discussion rules and gated-content access | Comments on a post, link, gallery, or recording, or replies to an existing comment. |
| `POST` | `/api/comment/:id/edit` | Authenticated; comment author | Updates the comment body. |
| `POST` | `/api/comment/:id/delete` | Authenticated; author or admin | Deletes or redacts the comment according to its replies. |
| `GET` | `/comment/:id` | Public; discussion access still applies | Redirects to the comment in its discussion (`302`); returns `404` if no destination is found. |
| `POST` | [`/api/thread/:id/reply`](#thread-reply) | Authenticated; discussion rules | Adds a reply and returns its record ID as a string, subject to lock and slow-mode rules. |

### Create Post

- Access: authenticated user. Publishing availability, topic count and allowlist, blocked and locked topic state, image ownership/publication, and the post/reply image-attachment setting are checked server-side. While publication workflows are enabled, only the publication owner or an authorized contributor may submit posts. The same publishing and topic-setting checks apply to thread creation.
- Request: only `{ title, content, topics, tags?, replyTo?, images?, previewImage?, requiredTier?, publicExcerpt? }`. `topics` and `images` contain topic and media record IDs; `replyTo` is a post record ID. In publication mode, `requiredTier` is a membership tier record ID and `publicExcerpt` is the author's public preview.
- The editor and API require a title of at least 4 UTF-16 code units after trimming and at most 128 as submitted. The API saves valid titles as submitted. Draft titles use the same maximum but can be blank or omitted. Post bodies, comment bodies, and public excerpts have no field-specific maximum.
- Authors can choose one of their active attachments as `previewImage` when publishing a public or paid post. Editing the post body does not change that selection.
- Response: `200` returns the created post's record ID as a string.
- Errors: `400` for malformed input, a missing required tier, or an excerpt without a tier; `401` without a valid session; `403` if publishing or image attachment is disabled, the requester is not the publication owner or a contributor while publication workflows are enabled, a topic is disallowed/blocked, or an image is unavailable or not permitted; `409` if a selected topic is locked or membership settings are sent outside publication mode.
- Side effects: creates the post and initializes the author's positive vote.
- Source: [route](../server/api/post/add.ts), [post manager](../server/utils/repos/PostManager.ts).
- Tests: [post API tests](../tests/parallel/posts.server.test.ts).

### Paid Publication Posts

- Posts, links, galleries, and recordings may require a shared `subscriptionTier`; a membership at that tier or a higher level grants access. Community threads are not publication content. The author, publication owner and contributors, and administrators can also read gated content.
- A member must have an active account membership that has not expired. Scheduled cancellation and failed renewal preserve access through the paid period; a confirmed successful full refund ends access, while pending or failed refunds do not.
- Free email subscriptions do not grant paid-post access; the paid membership must belong to a ClassicForum account.
- The Home header provides the publication identity; individual post responses retain their author byline without duplicating the publication name. Gated content details and feed previews include `access` with the required tier and optional author-written public excerpt. Viewers without access still receive public discovery metadata, including title, author, tags, topics, votes and score, status, moderation and edit state, and visit counts. Type-specific content, protected media, comments, and reply linkage remain hidden. The client uses the signed-in profile's single active membership tier to display the excerpt and prompt, but the server independently validates access and redacts gated content. Pinned content follows the same redaction rules.
- Comment creation on an inaccessible gated post is rejected; search omits both its body and comments below it. Image metadata and `/cdn/image/:id` return `404` to viewers without access; authorized image responses are not publicly cached.
- An active post returns its selected `previewImage: { id, url }` only while the image remains an active attachment owned by the author. Reordering attachments does not change the selection. If the image is no longer eligible, the API omits `previewImage` and `GET /cdn/post/:id/preview-image` returns `404` to viewers who can access the site.
- The preview URL follows private-site access rules and is not cached. It does not grant access to the original media URL or any other attachment.
- With no preview image in the response, unlocked cards can show the first attachment; locked cards show none. If the selected image fails to load, both homepage and feed cards hide it without substituting another attachment.
- Paid-post alert emails include the public excerpt or a membership prompt, never the gated body or protected media. The link does not grant access to the post.
- Source: [access manager](../server/utils/repos/PublicationAccessManager.ts), [post manager](../server/utils/repos/PostManager.ts), [feed pagination](../server/utils/feedPagination.ts), [search handler](../server/api/feed/search.ts), and [image routes](../server/api/image/%5Bid%5D/index.ts), [image CDN](../server/routes/cdn/image/%5Bid%5D/index.ts).
- Tests: [publication server tests](../tests/sequential/21-publication.server.test.ts).

### Link Publishing and Editing

- Publishing requires a title and an HTTP or HTTPS URL. The title must be at least 4 UTF-16 code units after trimming and at most 128 as submitted. The submitted URL is limited to 2,048 UTF-16 code units.
- Descriptions can be empty and are limited to 256 UTF-16 code units as submitted. Publishing may omit the description; description edits must include it. The forms and API use the same rules without truncating submitted values.
- Link drafts use the same maximums but allow incomplete titles and URLs. Automatically fetched preview metadata is separate from the authored description.

### Link Preview

- Access: authenticated user; targets are restricted to public HTTP and HTTPS addresses on default ports.
- Request: only `{ url }`, a string of at most 2048 UTF-16 code units. The editor applies the same limit before requesting previews or publishing.
- Response: `200` returns `{ title?, description?, imageUrl? }`; descriptions are limited to 256 characters. Unavailable or non-HTML metadata returns an empty object.
- Errors: `400` for an invalid body, invalid URL, or a target/redirect resolving to a private or reserved address; `401` without a valid session; `429` above 60 requests per minute from one client address.
- Side effects: performs a remote HTML/JSON request and caches its result in memory for ten minutes. DNS lookups, idle socket timeouts, redirect count, and response size are limited.
- Source: [route](../server/api/link/preview.ts), [preview manager](../server/utils/repos/LinkPreviewManager.ts).
- Tests: [preview manager and endpoint tests](../tests/parallel/links.server.test.ts).

### Thread Reply

- Access: authenticated user. The route checks that the parent thread exists and is not locked; slow mode may delay replies.
- Request: only `{ content, tags? }`; tags are `nsfw` or `spoiler`. Creating, editing, quoting, and replying to threads all require at least 4 UTF-16 code units after trimming and at most 512 as submitted. The original text is saved.
- Both thread reply composers and the inline thread editor check the same limit before submitting and leave rejected text intact for correction.
- Response: `200` returns the created reply's record ID as a string.
- Errors: `400` for an invalid body; `401` without a valid session; `404` if the parent thread does not exist; `409` if replies are locked; `429` while slow mode is active.
- Side effects: creates a reply, initializes the author's positive vote, and sends an in-app notification to the parent author subject to notification preferences.
- Source: [route](../server/api/thread/[id]/reply.ts), [thread manager](../server/utils/repos/ThreadManager.ts), [notification manager](../server/utils/repos/NotificationManager.ts).
- Tests: [thread API tests](../tests/sequential/19-threads.server.test.ts).

### Editor Drafts

- Access: authenticated user. Listing is scoped to the current user; detail, update, and delete operations require draft ownership.
- Request: `topics` is required and `tags` is optional for every draft. Omit `type` for a post draft. Other optional fields depend on the type:
  - `post`: `title`, `content`, `replyTo`, `images`, `previewImage`, `requiredTier`, `publicExcerpt`
  - `link`: `title`, `description`, `url`
  - `thread`: `content`, `images`, `quote`
  - `gallery`: `title`, `description`, `images`
  - `recording`: `title`, `description`, `media`
- Draft titles, URLs, and descriptions may be omitted or blank. The editor and API limit titles to 128, URLs to 2,048, and descriptions to 256 UTF-16 code units. Saving a draft does not run publish checks or shorten the text.
- Response: `GET /api/profile/drafts` returns the current user's drafts; `GET /api/profile/drafts/:id` and `POST` add/update return a `Draft`; delete returns `true`.
- Errors: `400` for invalid fields or changing a draft's type; `401` without a valid session; `403` for a draft or media asset the user cannot access; `404` when a detail or update target does not exist.
- Side effects: creates, updates, or deletes draft records. Image and audio references are checked before persistence; audio cannot be deleted while a draft references it. Saving a draft does not publish its content.
- Source: [draft routes](../server/api/profile/drafts/), [DraftManager](../server/utils/repos/DraftManager.ts), and [shared editor controller](../app/utils/editorDrafts.ts).
- Tests: [draft server tests](../tests/parallel/drafts.server.test.ts) cover type-specific persistence, ownership, audio references, and incomplete titles; [draft browser test](../tests/parallel/drafts.browser.test.ts) covers type labels, editor restoration, and Ctrl/Cmd+S; [Post editor browser tests](../tests/parallel/editor-post.browser.test.ts) cover draft retention after a failed publish and cleanup after success.

## Media

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | [`/api/image/upload`](#image-upload) | Confirmed account | Uploads an image and charges the applicable token cost. |
| `POST` | [`/api/gallery/publish`](#gallery-publication) | Confirmed account; gallery setting; image ownership; blocked-topic checks | Publishes owned images as a gallery. |
| `GET` | `/api/gallery?sortBy=&pageSize=&offset=` | Public | Returns active galleries with image descriptions when `feeds.images` is enabled; applies signed-in viewers' user/topic mute and block filters, including authors who block them. Anonymous results are unchanged. |
| `GET` | `/api/gallery/:id` | Public | Returns gallery details, image descriptions, and comments. |
| `GET` | `/api/gallery/:id/visit` | Public | Increments and returns the gallery visit counter. |
| `POST` | `/api/gallery/:id/edit` | Gallery owner | Updates the gallery description. |
| `POST` | `/api/gallery/:id/delete` | Gallery owner/admin | Deletes a gallery without comments and cleans up unused topic records. |
| `GET` | `/api/image/:id` | Public | Returns image metadata and owner details. Gated attachments require content access; profile photos are public. |
| `POST` | `/api/image/:id/delete` | Image owner/admin | Deletes an image; returns `409` if used by content or a profile. |
| `POST` | `/api/media/:id/delete` | Media owner/admin | Deletes unreferenced media, refunds its tokens, and queues its file for removal. |
| `GET` | `/api/recording?sortBy=&pageSize=&offset=` | Public; audio feed enabled | Returns a page of active recordings and applies signed-in viewers' user/topic mute and block filters. |
| `GET` | `/api/recording/:id?sortBy=` | Public | Returns a recording, lifecycle status, optional media asset, and sorted comments. |
| `POST` | `/api/recording/publish` | Confirmed account; audio publishing enabled; media owner; topic checks | Publishes an uploaded audio asset and returns its Recording ID. |
| `POST` | `/api/recording/:id/edit` | Recording owner | Updates the title and description of an unlocked recording. |
| `POST` | `/api/recording/:id/delete` | Recording owner/admin | Deletes an uncommented Recording or redacts one with comments; refunds and queues its audio asset. |
| `POST` | `/api/recording/:id/archive` | Admin | Archives a Recording. |
| `POST` | `/api/recording/:id/restore` | Admin | Restores an archived Recording. |
| `POST` | `/api/recording/:id/tag/add` | Moderator/admin | Adds a content warning tag to a recording. |
| `POST` | `/api/audio/upload` | Confirmed account; token balance | Uploads a private audio asset and charges the applicable token cost. |
| `GET` | `/api/audio/:id` | Authenticated; audio owner | Returns staged audio details for the owner's Recording editor. |

### Image Upload

- Access: authenticated, confirmed user.
- Request: multipart form data with a `file` and an optional `description`. Supported formats are GIF, WebP, PNG, and JPEG with matching MIME type and file contents. Use the optional `linked` query parameter to reserve the upload for your `user:...` profile or a `topic:...` you manage.
- The uploader and API limit descriptions to 256 UTF-16 code units. A line break counts as one unit whether it uses LF, CRLF, or CR. Validation does not rewrite the description.
- Response: `200` returns `{ media: Image, tokens: number }`. As in image details, `media.user` contains the owner's `{ id, name, roles }`, not just the record ID.
- Errors: `400` for an invalid upload or `linked` value; `401` without a valid session; `403` if unconfirmed or not allowed to manage the target; `404` for a missing topic; `503` if image uploads are disabled; `409` for insufficient tokens.
- Side effects: deducts tokens, creates an image asset, and writes the file. A linked upload cannot be reassigned or attached to content; saving it as the photo is a separate request.
- Source: [route](../server/api/image/upload.ts), [media manager](../server/utils/repos/MediaManager.ts), [media processing](../server/utils/media.ts).
- Tests: [media API tests](../tests/parallel/media.server.test.ts).

### Audio Upload

- Method: `POST /api/audio/upload`.
- Access: authenticated, confirmed user.
- Request: multipart form data containing a `file`; supported format is MPEG Layer III audio (`audio/mpeg` and an MP3 frame). Staged audio does not store a description; the recording description is submitted when publishing.
- Response: `200` returns `{ media: Media, tokens: number }`; the upload creates a private audio asset, not a publication.
- Errors: `400` for a missing, unsupported, mislabeled, or invalid upload; `401` without a valid session; `403` if the account is unconfirmed; `503` if audio uploads are disabled; `409` for insufficient tokens.
- Side effects: deducts tokens, creates the media asset, and writes the file. The owner can preview or remove the staged asset; removal refunds tokens and queues the file for deletion.
- Source: [route](../server/api/audio/upload.ts), [media manager](../server/utils/repos/MediaManager.ts), [media processing](../server/utils/media.ts).
- Tests: [media and audio lifecycle tests](../tests/sequential/10-media.server.test.ts), [media API tests](../tests/parallel/media.server.test.ts).
- `GET /api/audio/:id` returns metadata only to the authenticated owner; it is used to restore a Recording draft's staged audio. Missing or non-audio media returns `404`, and another user's audio returns `403`.

### Recording Publication

- Method: `POST /api/recording/publish`.
- Access: authenticated, confirmed user. The audio setting, media ownership/category, active topics, topic blocks, and topic cooldown are checked server-side.
- Request: accepts only `{ media, title, description, topics, tags? }`. `media` is a media record ID and `topics` requires at least one topic record ID. Recording titles must be at most 128 UTF-16 code units as submitted and at least 4 after trimming surrounding whitespace; both publishing and editing save the trimmed title. Descriptions may be at most 256 characters.
- Response: `200` returns the created Recording's record ID as a string.
- Errors: `400` for malformed metadata or invalid media; `401` without a valid session; `403` if the account is unconfirmed, the media belongs to another user, or a topic is blocked; `404` if the staged media or topic does not exist; `409` if the media was published, a topic is locked, or its cooldown is active; `503` if audio publishing is disabled.
- Side effects: creates the publication transactionally while retaining the media asset; failures leave the staged upload available for retry. The owner can remove an unpublished asset through `POST /api/media/:id/delete` to receive a token refund.
- Source: [publish route](../server/api/recording/publish.ts), [RecordingManager](../server/utils/repos/RecordingManager.ts).
- Tests: [audio publication tests](../tests/sequential/10-media.server.test.ts).

### Audio Availability and Moderation

- `GET /api/recording` requires the audio feed to be enabled and returns active records in a page, sorted by `new`, `hot`, or `top`.
- `GET /api/recording/:id?sortBy=` returns the publication, comments, and optional media asset, including lifecycle status. The detail page hides the player for non-active audio from non-admins.
- `POST /api/recording/:id/delete` returns `{ refundedTokens, preserved }`. It deletes a Recording without comments; with comments, it redacts the title and description, clears tags and topics, and retains the page and discussion. Both paths delete and refund the audio asset and queue its file for cleanup.
- `GET /cdn/audio/:mediaId` streams active published audio publicly and supports single byte ranges (`206 Partial Content`, `Content-Range`, and `Accept-Ranges`). Unsatisfiable ranges return `416` with the total file size. Unpublished staged media is owner-only; non-active publications require an admin session.
- Audio reports use `POST /api/report/send` and are reviewed through the admin-only global queue because Audio has no topic scope. Removing reported audio quarantines it, excludes it from the public list and public playback, and notifies the owner and complainants; the owner can appeal.
- Source: [recording list](../server/api/recording/index.ts), [recording detail](../server/api/recording/[id]/index.ts), [audio CDN route](../server/routes/cdn/audio/[fileName]/index.ts), [report route](../server/api/report/send.ts), [report manager](../server/utils/repos/ReportManager.ts).
- Tests: [Audio moderation lifecycle](../tests/sequential/17-reports.server.test.ts).

### Gallery Publication

- Method: `POST /api/gallery/publish`.
- Access: authenticated, confirmed user. Image uploads and gallery publishing must both be enabled. Every image must exist, be active, and be owned by the caller; blocked-topic, cooldown, and locked-topic checks also apply.
- Request: only `{ images, title, description, topics, tags? }`. `images` is a nonempty list of media record IDs, `topics` lists topic record IDs, and `tags` lists supported content tags.
- The title must be at least 4 UTF-16 code units after trimming and at most 128 as submitted. The description may be empty and is limited to 256 UTF-16 code units as submitted.
- `POST /api/gallery/:id/edit` accepts only `{ description }` with the same limit. Both forms check their limits before submitting without truncating the text.
- Response: `200` returns the created gallery's record ID as a string.
- Errors: `400` for malformed input or missing images; `403` if a topic is blocked, uploads or gallery publishing are disabled, or an image is unavailable or not owned by the caller; `404` if an image does not exist. Locked-topic and cooldown errors come from moderation checks.
- Side effects: creates the gallery transactionally and initializes the author's positive vote.
- Source: [publish handler](../server/api/gallery/publish.ts), [gallery manager](../server/utils/repos/GalleryManager.ts), [topic cooldown checks](../server/utils/repos/ModerationManager.ts).
- Tests: [gallery API tests](../tests/parallel/galleries.server.test.ts) cover publication and ownership; [image policy tests](../tests/sequential/10-media.server.test.ts) cover independent policy enforcement and existing-content visibility.

## Moderation

### Reports and Appeals

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | [`/api/report/send`](#submit-report) | Authenticated | Adds a report complaint to a content subject. |
| `GET` | `/api/report` | Admin | Lists reports in the global moderation queue. |
| `POST` | `/api/report/:id/appeal` | Authenticated; subject owner | Appeals the removal of the owner's content. |
| `POST` | `/api/report/:id/{resolve,reopen,remove}` | Admin | Resolves or reopens a global report, or removes the reported content. |
| `POST` | `/api/report/:id/appeal/{accept,reject}` | Admin | Accepts or rejects a global report appeal. |
| `GET` | `/api/profile/appeals/:id` | Authenticated; report owner | Returns the owner's view of a report appeal, with the subject as a record ID. |
| `GET` | [`/api/topic/:topic/reports`](#topic-report-queue) | Moderator/admin; topic-scoped | Lists reports visible in a topic moderation queue. |
| `POST` | `/api/topic/:topic/reports/:id/{resolve,reopen}` | Assigned moderator for reports in that topic; admin with global scope | Resolves or reopens a topic report. |
| `POST` | `/api/topic/:topic/reports/:id/remove-topic` | Assigned moderator | Removes the reported content from the selected topic only. |
| `POST` | `/api/topic/:topic/reports/:id/remove` | Admin | Removes the reported content site-wide via the topic queue. |
| `POST` | `/api/topic/:topic/reports/:id/appeal/{accept,reject}` | Assigned moderator for reports in that topic; admin with global scope | Accepts or rejects an appeal in the topic queue. |
| `GET` | `/api/moderator/reports` | Moderator | Lists reports on others' content across assigned topics, excluding appeals of the moderator's own decisions. Moderators with the admin role can see reports outside their assignments and are not filtered by appeal recusal. |
| `GET` | `/api/admin/logs/moderator` | Admin | Returns the latest 100 moderator log records. |

- Request: appeals accept only `{ reason }`. Decisions accept only `{ message }`. Both require nonblank text.

### Submit Report

- Access: authenticated user.
- Request: only `{ subject, reason }`, with a subject record ID and a nonblank reason.
- Response: `204` when the complaint is accepted; no body.
- Errors: `400` for an invalid body or blank reason; `401` without a valid session. Other subject and rate-limit failures are returned as errors.
- Side effects: creates one report record per subject and appends subsequent complaints to that record. Audio is supported as a report subject and appears in the admin global queue.
- Source: [route](../server/api/report/send.ts), [report manager](../server/utils/repos/ReportManager.ts).
- Tests: [report workflow and Audio moderation tests](../tests/sequential/17-reports.server.test.ts).

### Topic Governance

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/topic/:topic/profile` | Assigned moderator/admin | Returns topic moderation settings and photo. |
| `POST` | `/api/topic/:topic/update` | Assigned moderator/admin | Updates the topic description, rules, and moderation settings. |
| `PUT` | `/api/topic/:topic/photo` | Assigned moderator/admin | Sets the public topic photo from `{ photo: "media:..." }` (own active upload linked to this topic). Refunds the replaced upload to its owner; returns `409` if the refund would exceed their token balance limit. Returns `true` on success. |
| `POST` | `/api/topic/:topic/photo/clear` | Assigned moderator/admin | Unlinks the photo without deleting the image. No body; returns `true`. |
| `POST` | `/api/topic/:topic/request-moderation` | Confirmed account; topic below the moderator request threshold | Requests moderator access while the assigned moderator count is below `moderation.perTopic`. |
| `POST` | `/api/topic/:topic/moderators/remove` | Admin | Removes a moderator's assignment to the topic. |
| `GET` | `/api/moderator/topics` | Moderator | Lists topics assigned to the current moderator. |
| `GET` | `/api/moderator/request` | Moderator | After reviewing approval thresholds, lists the caller's own requests and requests for assigned topics; each request's `topic` is a record ID. Moderators with the admin role see all requests. |
| `POST` | [`/api/moderator/request/:id/{approve,deny}`](#moderator-request-decisions) | Moderator/admin | Records a decision; admins can approve below the configured threshold. |
| `GET` | `/api/topic/:topic/pins/manage` | Assigned moderator/admin | Lists manageable pins for a topic; each pin's `topic` is a record ID. |
| `POST` | `/api/topic/:topic/pins/add` | Assigned moderator/admin | Pins an active top-level post, thread, gallery, or link in the topic. |
| `POST` | `/api/topic/:topic/pins/:id/{update,delete}` | Assigned moderator/admin | Activates, deactivates, or deletes a topic pin. |
| `POST` | `/api/topic/:topic/{lock,unlock}` | Admin | Locks or unlocks a topic. |

Topic profile updates require `description` and `rules` strings. Empty strings are allowed. The editor and API limit the submitted description to 512 UTF-16 code units and the submitted rules to 8,192. Existing longer text remains readable without being rewritten, but must be shortened to save the profile.

### Moderator Request Decisions

- Methods: `POST /api/moderator/request/:id/approve` and `POST /api/moderator/request/:id/deny`.
- Access: moderator or admin. Applicants cannot approve their own requests unless they are admins, and cannot deny their own requests.
- Request: `POST /api/topic/:topic/request-moderation` requires a confirmed account and returns `204` when created.
- Errors: `409` for an existing or ineligible request, a closed request, or a repeated same-kind decision.
- Request eligibility: new requests are rejected once the topic's assigned moderator count reaches `moderation.perTopic`. This is not a hard roster cap; requests created earlier may still be approved after the threshold is reached. The limit and decision thresholds are read inside the transactions that use them.
- Response: approval returns `{ approved, user, topic }`; denial records the vote.
- Side effects: an approval closes the request if approvals outnumber denials and either reach the threshold or the current vote is from an admin. The applicant gains the moderator role and topic assignment and receives a notification. Denials close the request when they reach the threshold and outnumber approvals. Reading the queue or updating application settings also reconciles pending requests, counting existing approvals from current admins toward the exception without recording another vote.
- Source: [request route](../server/api/topic/[topic]/request-moderation.ts), [queue route](../server/api/moderator/request/index.ts), [approval route](../server/api/moderator/request/[id]/approve.ts), [denial route](../server/api/moderator/request/[id]/deny.ts), [moderation manager](../server/utils/repos/ModerationManager.ts).
- Tests: [moderation tests](../tests/sequential/16-moderation.server.test.ts) cover duplicate decisions, threshold promotion and closure, notifications, reconciliation, and audit records; [publishing settings tests](../tests/sequential/12-publishing.server.test.ts) cover request eligibility and queued approvals.

### Content Enforcement

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/moderation/:type/:id` | Moderator/admin | Returns the moderation state for a target. |
| `POST` | `/api/{post,gallery,image}/:id/report` | Authenticated | Reports a post, gallery, or image. |
| `POST` | `/api/{post,thread,gallery,link,recording}/:id/tag/add` | Moderator/admin | Adds a content warning tag. |
| `POST` | `/api/moderation/:type/:id/{lock,slow}/{apply,clear}` | Moderator/admin; target-scope checks | Applies or clears a discussion lock or slow mode. |

- Request: reports accept only `{ reason }`; tag actions accept only `{ tag }` (`nsfw` or `spoiler`).
- Lock takes `{ scope: "item" }`. Slow mode takes `{ interval }` in seconds from the configured options and applies only to posts, threads, and galleries. Clear actions take no body.

### Topic Report Queue

- Access: authenticated moderator assigned to the topic, or admin. The query also applies subject visibility and moderator-recusal rules.
- Request: `topic` route parameter; no body.
- Response: `200` returns the `Report[]` visible to the caller for that topic.
- Errors: `401` without a valid session; `403` without the moderator/admin role or topic authorization.
- Side effects: none; this is a read-only moderation queue.
- Source: [route](../server/api/topic/[topic]/reports.ts), [report manager](../server/utils/repos/ReportManager.ts).
- Tests: [report workflow tests](../tests/sequential/17-reports.server.test.ts).

## Engagement

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | [`/api/vote/:id/:kind`](#vote) | Authenticated; voting settings | Sets or resets the current user's vote on a voteable record. |
| `POST` | `/api/vote/:id/{save,unsave}` | Authenticated; post, link, thread, gallery, or recording target | Saves or removes eligible content from the current user's saved items. |
| `POST` | `/api/user/:id/{follow,unfollow,save,unsave}` | Authenticated | Manages the current user's relationship with another user; following is rejected if either user blocks the other. |
| `POST` | `/api/topic/:topic/{follow,unfollow}` | Authenticated | Follows or unfollows a topic; following is rejected if the caller has blocked it. |
| `POST` | [`/api/award/:table/:id`](#awards) | Authenticated; user or content target | Transfers 64 tokens to the target owner. |
| `POST` | `/api/profile/referral` | Authenticated; token use enabled; block checks | Redeems a referral code and rewards the referrer. |

### Vote

- Access: authenticated user; `kind` is `positive`, `misleading`, `negative`, or `reset`. Adding or changing votes requires `voting.enabled`; misleading and negative votes also require their respective setting.
- Request: target record ID and vote kind in the path; no body.
- Response: `200` returns the target's current vote sets.
- Errors: `401` without a valid session; `403` if voting or the requested vote type is disabled. The database operation enforces target and record constraints.
- Reset is allowed regardless of voting settings and removes only the caller's vote from all vote types. Disabling voting settings does not clear stored votes.
- Side effects: updates the caller's vote state, removing their vote from the other categories when setting a vote.
- Source: [positive vote route](../server/api/vote/[id]/positive.ts), [engagement manager](../server/utils/repos/EngagementManager.ts).
- Tests: [vote API tests](../tests/parallel/votes.server.test.ts) and [voting availability tests](../tests/sequential/13-voting.server.test.ts).

### Content Saves

- Access: authenticated user; targets must be posts, links, threads, or galleries.
- Request: target record ID and `save` or `unsave` action in the path; no body.
- Response: `200` returns `true`; repeated actions are idempotent.
- Errors: `400` for an unsupported target type; `401` without a valid session; `404` if the target does not exist.
- Side effects: adds or removes the current user from `votes.saves`; user-profile subscriptions remain separate.
- Source: [save route](../server/api/vote/[id]/save.ts), [content manager](../server/utils/repos/ContentManager.ts).
- Tests: [engagement tests](../tests/sequential/15-engagement.server.test.ts).

### Visit Counters

- Methods: `GET /api/user/:id/visit`, `GET /api/topic/:topic/visit`, and `GET /api/{post,thread,gallery,link}/:id/visit`.
- Access: public.
- Response: `200` returns the incremented visit count.
- Side effects: increments the target's `visits` field.
- Source: [visit route](../server/api/post/[id]/visit.ts), [content manager](../server/utils/repos/ContentManager.ts).
- Tests: [visit counter tests](../tests/parallel/visits.server.test.ts).

### Awards

- Method: `POST /api/award/:table/:id`.
- Target: `table` and `id` identify a user, post, thread, gallery, link, recording, or comment.
- Access: authenticated. The caller cannot award themselves, a deleted user, a blocked target, or an already-awarded target. Content awards also respect blocked-topic settings. The caller needs 64 tokens; user recipients must remain below the token cap.
- Response: `200` returns `{ awarded: true }`.
- Errors: `400` for an invalid/unsupported target or self-award; `403` for a block-policy rejection; `404` if the target is missing; `409` for duplicate awards, deleted users, insufficient balance, or recipient-cap failures.
- Side effects: transfers 64 tokens and records the award transactionally, then sends the target owner an in-app notification. User and content targets retain their distinct policy checks.
- Source: [award route](../server/api/award/[table]/[id].post.ts), [engagement manager](../server/utils/repos/EngagementManager.ts), [notification manager](../server/utils/repos/NotificationManager.ts).
- Tests: [engagement tests](../tests/sequential/15-engagement.server.test.ts), [thread tests](../tests/sequential/19-threads.server.test.ts), [media tests](../tests/sequential/10-media.server.test.ts), [filter tests](../tests/parallel/filters.server.test.ts), and [award workflow browser tests](../tests/parallel/award-workflow.browser.test.ts).

## Administration and Curation

These endpoints manage privileged roles, the Product catalog, and application-wide content curation.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/admin/role/{add,remove}` | Admin | Grants or revokes the admin, developer, or moderator role. |
| `GET` | `/api/admin/publication` | Admin | Reads the single server publication when set up. |
| `GET` | `/api/admin/publication/analytics` | Admin | Returns publication totals and ranked stories. |
| `POST` | `/api/admin/publication/create` | Admin | Creates the single server publication with the creating administrator as owner. |
| `POST` | `/api/admin/publication/update` | Admin | Updates the publication masthead and newsletter prompt. |
| `POST` | `/api/admin/publication/contributors/add` | Admin; contributor additions enabled | Adds a user as a publication contributor and author. |
| `POST` | `/api/admin/publication/contributors/remove` | Admin | Removes a publication contributor and its managed author role. |
| `GET` | `/api/admin/subscription/tier` | Admin | Lists the server-wide membership tier ladder. |
| `POST` | `/api/admin/subscription/tier/create` | Admin | Creates an ordered tier in the server-wide membership ladder. |
| `GET` | `/api/admin/products` | Admin | Lists Product records, including draft and archived versions. |
| `POST` | `/api/admin/products/create` | Admin | Creates a draft Product at the next version for its stable key. |
| `POST` | `/api/admin/products/:id/update` | Admin | Updates a draft Product without changing its key or version. |
| `POST` | `/api/admin/products/:id/version` | Admin | Creates a new draft version from an active or archived Product. |
| `POST` | `/api/admin/products/:id/publish` | Admin | Activates a draft and archives the prior active version for its key. |
| `POST` | `/api/admin/products/:id/archive` | Admin | Archives a draft or active Product. |
| `GET` | `/api/admin/pin` | Admin | Lists application pins and their moderation state. |
| `POST` | `/api/admin/pin/:id/update` | Admin | Activates or deactivates an application pin. |
| `POST` | `/api/admin/pin/:id/delete` | Admin | Deletes an application pin. |
| `GET` | `/api/admin/registration` | Admin | Lists registration requests and invite redemption state, including computed expiry. |
| `POST` | `/api/admin/registration/invite` | Admin | Issues and emails a single-use invitation. |
| `POST` | `/api/admin/registration/:id/{approve,reject,revoke}` | Admin | Approves or rejects a pending request, or revokes an active invitation. |
| `POST` | `/api/{post,thread,gallery,link}/:id/archive` | Admin | Archives content. |
| `POST` | `/api/{post,thread,gallery,link}/:id/restore` | Admin | Restores archived content. |
| `POST` | `/api/{post,thread,gallery,link}/:id/pin` | Admin | Queues an application pin for content; admins activate it through `/api/admin/pin/:id/update`. |

- Archive no longer toggles. To return archived content to active, use Restore. Both actions can be repeated without reversing the state.
- Source: [role routes](../server/api/admin/role/), [user manager](../server/utils/repos/UserManager.ts).

### Publication Administration

- `GET /api/publication` returns the active publication's public identity, or an empty response if there is no active publication. `GET /api/publication/posts` returns its active posts using the standard feed pagination and sorting contract. Both remain available when publication workflows are disabled.
- In publication mode, `publications.home` displays the editorial homepage at `/`, newest stories first. `publications.feed` allows Classic Feed and its configured tabs. Publication mode requires at least one of the two options. Outside publication mode, these options do not affect feed navigation.
- When Classic Feed and the Home tab are enabled but the editorial homepage is off, `/feed` and `/feed/home` redirect to the Publication tab at `/feed/publication`. Private-site access rules still apply, and feed APIs remain available independently of navigation.
- Admin route access: all `/api/admin/publication` routes require the admin role.
- `GET /api/admin/publication` returns the publication record, or an empty response before it is created.
- Before a publication exists, all workspace pages redirect to `/publication/profile/editor` for setup. Creating the publication opens **Publication > Profile**, where administrators can view it and its contributors. The old `/admin/publication` bookmark opens Profile after setup.
- In **Publication > Analytics**, see the totals and rank stories by publish date, visits, or comments. Use **Refresh** to reload the counts.
- `GET /api/admin/publication/analytics` counts active publication posts, including posts that require a membership. It excludes standalone, archived, quarantined, and deleted posts. Each ranking lists up to eight stories with their ID, title, publish date, and counts. Totals include all qualifying stories, not just those listed.
  - `totals.stories` groups the active story count (`total`), **Recent** stories published in the last 30 days (`recent`), and **Members** stories with a required membership tier (`members`). **Public** is `total` minus `members`: stories with no tier requirement. Site access rules still apply.
  - Visits count lifetime increments after the starting value of one. They do not measure unique readers or show traffic by date.
  - Comments count records still kept on each post, including nested replies and any retained placeholders.
  - **Followers** (`totals.followers`) counts accounts currently following the publication's post alerts, not newsletter subscribers.
  - Reports are not cached. A publication with no active stories returns zero story, visit, and comment totals and empty rankings. The alert follower count is independent. If no publication is configured, the route returns `404`.
- `POST /api/admin/publication/create` accepts only `{ name }`; the authenticated administrator becomes its initial owner. The name must contain non-whitespace text and be at most 128 UTF-16 code units before trimming. A second publication creation returns `409`; malformed input returns `400`; disabled publication workflows return `403`.
- From **Publication > Profile**, select **Edit** to change the name and optional Markdown description shown on the homepage and Publication feed. The newsletter prompt is on by default and appears with stories on the editorial homepage only. Clear the title to use the publication name, or clear the message to remove it. Hiding the prompt does not affect the alert bell. Newsletter signup is not available yet.
- `POST /api/admin/publication/update` replaces `name`, optional `description`, and `prompt`. The prompt requires `visible` and accepts optional `heading` and `message`. The name and heading are limited to 128 UTF-16 code units each; the description and message are limited to 512. The server saves valid text as submitted. Omit an optional text field to clear it.
- The update returns the publication without changing its owner, contributors, or posts. It returns `400` for invalid input, `403` if publication workflows are disabled, or `404` if no publication exists.
- `POST /api/admin/publication/contributors/add` and `/remove` accept only `{ user }` with a user record ID and return the updated publication. Adding the owner or an existing contributor returns `409`; unknown users and non-contributors return `404`; invalid input returns `400`. These changes are rejected with `403` while publication workflows are disabled.
- In **Admin > Settings > Publishing**, use **allow contributors** (`publications.contributors`) to show the **Publication > Contributors** tab and its **Add** action. When off, `/add` returns `403`. Existing contributors can still publish, and administrators can remove them at `/publication/contributors`. Published stories and bylines stay intact. The setting is off on new installs and remains enabled on upgrade for sites already in publication mode.
- `publications.enabled` controls new publication operations, the top-level Publication workspace, and where the publication is presented. When disabled, administrators can still read existing publication state through the API. Existing content and member access are preserved.
- Source: [publication routes](../server/api/admin/publication/) and [PublicationManager](../server/utils/repos/PublicationManager.ts).
- Tests: [publication server tests](../tests/sequential/21-publication.server.test.ts) cover feature gating, authentication, authorization, input validation, initial ownership, contributor management, reading, and duplicate creation.

### Subscription Tiers

- Access: the tier-management routes require the admin role; the public tier-list route requires no authentication.
- `GET /api/membership/tiers` returns each server-wide tier's ID, name, level, and creation time for the publication post editor.
- `GET /api/admin/subscription/tier` returns each server-wide tier's ID, name, level, and creation time.
- `POST /api/admin/subscription/tier/create` accepts only `{ name, level }`. `name` must contain non-whitespace text and be at most 128 UTF-16 code units as submitted. `level` must be a positive integer; names and levels are unique across the server's tier ladder. Conflicts return `409` and malformed input returns `400`.
- Tiers are ordered access levels with no configured count limit. Membership Products and `publicationContent.requiredTier` use the same tier records; higher membership tiers inherit access to content requiring lower tiers. See [Paid Publication Posts](#paid-publication-posts) for enforcement and redaction behavior.
- Membership Product drafts select a tier through `fulfillment.tier`. Product price remains in minor currency units, using the installation currency and supported recurring intervals. Zero-price subscription Products are allowed.
- No tier deletion route exists. Since nested flexible Product fulfillment cannot use a schema `REFERENCE`, any future tier deletion workflow must reject deletion while a Product references the tier.
- Source: [public membership tier route](../server/api/membership/tiers.get.ts), [subscription tier routes](../server/api/admin/subscription/tier/), [SubscriptionManager](../server/utils/payments/SubscriptionManager.ts), and [ProductManager](../server/utils/payments/ProductManager.ts).
- Tests: [Stripe server tests](../tests/parallel/stripe.server.test.ts) cover public tier listing, admin tier authorization, creation, uniqueness, Product references, and zero-price Products; [Store product browser tests](../tests/parallel/store-products.browser.test.ts) cover selecting a tier in the Product editor.

### Product Catalog Management

- Access: all `/api/admin/products` routes require the admin role.
- `GET /api/admin/products` returns every Product version, including draft and archived records.
- `POST /api/admin/products/create` accepts `{ type, key, name, price, billing, fulfillment }` and creates a draft at the next version for `key`. Only one draft for a key may exist at a time.
- `POST /api/admin/products/:id/update` accepts the same shape and updates only a draft; `key` and `version` remain immutable. `POST /api/admin/products/:id/version` copies an active or archived Product into the next draft version.
- `POST /api/admin/products/:id/publish` atomically activates a draft and archives any active predecessor with the same key. `POST /api/admin/products/:id/archive` archives a draft or active Product. Illegal status transitions return `409`; malformed values return `400`.
- Validation: `type` and `key` start with a lowercase letter and allow lowercase letters, digits, and hyphens, up to 64 characters. `name` must be nonblank and at most 128 UTF-16 code units as submitted. `price` is a non-negative safe integer in minor currency units. Only `fulfillment` allows extra fields.
  - Token products use `billing.mode: "payment"`, omit `billing.interval`, and grant 1 to 65,536 tokens.
  - Membership products use `billing.mode: "subscription"`, a `week`, `month`, or `year` interval, and a `fulfillment.tier` ID. Other products cannot set a tier.
  - Other types accept either billing mode and an optional supported interval. They cannot be purchased without a fulfillment workflow.
- Side effects: activating a new version preserves prior Product records for history and existing Checkout references. Checkout line items keep their original price, type, fulfillment, and applicable interval.
- UI: Product management is in the admin-only Store tab at `/store/products` and `/store/products/editor`. Membership Products select an existing server-wide tier in the editor. The old `/admin/products` routes are no longer available.
- Source: [admin Product routes](../server/api/admin/products/) and [ProductManager](../server/utils/payments/ProductManager.ts), which owns Product draft validation and catalog persistence.
- Tests: [Stripe server tests](../tests/parallel/stripe.server.test.ts) cover Product API access control, creation, update, versioning, publication, and archival; [Store product browser tests](../tests/parallel/store-products.browser.test.ts) cover catalog editing, legacy redirects, and non-admin route rejection.

### Registration Requests and Invitations

- `GET /api/admin/registration` returns the registration list with status, relevant timestamps, and a computed `expired` flag.
- `POST /api/admin/registration/invite` accepts `{ email }` and returns `400` for malformed bodies. `POST /api/admin/registration/:id/approve` turns a pending request into an invitation; both send a one-use code to the invitation email. The code is bound to that email.
- `POST /api/admin/registration/:id/reject` closes a pending request. `POST /api/admin/registration/:id/revoke` disables an unredeemed invitation.
- Invitation email delivery uses SMTP directly. A delivery failure returns `503` and revokes the newly issued invitation, so an administrator can issue a replacement.
- Access: all management endpoints require the admin role.
- Source: [registration admin routes](../server/api/admin/registration/), [registration manager](../server/utils/repos/RegistrationManager.ts).

## Platform Settings

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | [`/api/settings/:id`](#application-settings-read-and-update) | Public | Returns application settings for the requested ID. |
| `POST` | [`/api/admin/settings/:id/update`](#application-settings-read-and-update) | Admin | Updates application settings and reviews pending moderation approvals when the threshold changes. |
| `POST` | [`/api/admin/settings/:id/setup/complete`](#application-settings-read-and-update) | Admin | Marks setup complete without changing other application settings. |

### Application Settings Read and Update

- Methods: `GET /api/settings/:id` reads settings publicly; `POST /api/admin/settings/:id/update` requires an admin and accepts the complete `AppSettings` object; `POST /api/admin/settings/:id/setup/complete` requires an admin and takes no body.
- Response: reads and successful updates return the settings object. Setup completion returns only the updated `admin` object, with `setup: true`.
- Account settings are under **Admin > Settings > Admin**. `admin.accounts.usernameChanges` defaults to `true`. If disabled, a profile update that changes the username returns `403` and saves nothing. Updates with the current username, registration, and login still work.
- `admin.accounts.changeCooldown` is a duration string from `0s` through `1y`, inclusive, with a default of `30d`. Enter `0s` to remove the wait without changing whether renames are allowed. The profile API applies the current cooldown to the last recorded rename and returns `409` without saving if the user tries to rename too soon.
- `admin.accounts.sessionDuration` is a duration string from `1d` through `30d`, inclusive. The default is seven days. Enter a value such as `7d` or `1d12h`; responses may use an equivalent spelling. The same limit applies to existing sessions as described under [Private Access and SSR Session](#private-access-and-ssr-session).
- Hot ranking: `feeds.hot.window` accepts 1 to 720 whole hours. Omit it from the update or clear it in Admin Settings to use the default ranking. `feeds.hot.recency` is the separate Topics activity window (1 to 720 hours; default 24).
- Thread images: `media.images.attachments.threadLimit` accepts 1 to 10 images (default 3).
- Classic Forum defaults: post and link publishing, image uploads and galleries, and the Home, Posts, Links, Galleries, and Topics feeds are enabled. Thread publishing and its feed, audio/video/poll publishing and feeds, personal custom feeds, and publication mode are disabled. Upgrades preserve existing saved settings.
- Payment defaults: `tokens.enabled` and `media.tokens.enabled` are `false`; each of `payments.checkout.enabled`, `payments.store.enabled`, `payments.products.enabled`, and `payments.subscriptions.enabled` is also `false`. Checkout can only be enabled while Store is enabled and the configured Stripe provider, test-mode API key, webhook signing secret, public base URL, and currency pass local readiness checks; a failed check leaves saved settings unchanged. Disabling Store also disables checkout, and re-enabling Store does not re-enable checkout. Token offer visibility requires Store, product-sales, and token-use settings; membership offer visibility requires Store and subscriptions, independently of token use. Each purchase capability additionally requires checkout.
- Disabling token use returns `409` if a token Checkout is creating or open, or if a completed token Checkout still has a paid credit to grant. Existing balances are kept. Expired or failed Checkouts, completed Checkouts with no pending credit, and nonterminal memberships do not block the change. While tokens are off, paid membership invoices record the stipend as skipped without affecting the paid period.
- Disabling subscriptions is blocked while a membership checkout is creating/open, a completed checkout awaits subscription linkage, or a membership is pending, active, or overdue. A database function checks these obligations in the same transaction that writes settings; rejected updates persist none of the submitted settings, and blocker responses do not disclose account or provider details. Store, product sales, and checkout remain independently disableable subject to the Store dependency; recovery and processing of existing payments remain available.
- Validation: `publications.enabled`, `publications.home`, and `publications.feed` are booleans. [Registration](#registration) explains registration modes and invite expiry. `appearance.mode` is `light` (default) or `dark`, and `appearance.allowModeSwitch` defaults to `true`. Appearance colors use six-digit hex values prefixed with `#`; CSS derives shades from these base colors.
- Errors: `400` for invalid update payloads or values; `409` when a token-use or subscription change is blocked by the obligations described above; `503` when Checkout is being enabled without locally valid provider configuration. Rejected updates do not change saved settings.
- New token and membership checkout creation uses a standalone `SettingsManager` capability assertion and provider-readiness check before persisting the checkout. The assertion is separate from checkout creation, so a concurrent settings change may race with a purchase attempt. Token, membership, and retry session creation each independently check provider readiness; retry remains available when new sales are disabled if provider configuration is ready. These local checks do not verify Stripe connectivity, currency acceptance, or the actual webhook signing-secret pairing.
- Side effects: when the moderation approval threshold changes, the update re-evaluates pending moderator requests using the new threshold and the [admin approval exception](#moderator-request-decisions); qualifying approvals can grant moderator roles and topic assignments, close requests, and send notifications. Appearance-only updates do not reprocess requests.
- Source: [public settings route](../server/api/settings/[id]/index.ts), [admin update route](../server/api/admin/settings/[id]/update.ts), [setup completion route](../server/api/admin/settings/[id]/setup/complete.post.ts), [settings manager](../server/utils/repos/SettingsManager.ts), [moderation manager](../server/utils/repos/ModerationManager.ts).
- Tests: [settings tests](../tests/sequential/18-settings.server.test.ts) cover setup completion, payment, color, and mode defaults, capability persistence, disable blockers, atomic rejection, terminal-state release, standalone purchase assertions, concurrent referral rewards, authorization, and invalid-update safety; [admin setup browser tests](../tests/sequential/38-admin-setup.browser.test.ts) cover skipping setup by closing the tutorial; [media tests](../tests/sequential/10-media.server.test.ts) and [award tests](../tests/sequential/15-engagement.server.test.ts) verify free uploads and blocked awards when token use is disabled; [settings browser tests](../tests/parallel/admin-settings.browser.test.ts) cover palette application and mode preferences; [moderation tests](../tests/sequential/16-moderation.server.test.ts) cover threshold reconciliation and ensure appearance-only updates do not reprocess requests.

## Payment Webhooks

This section documents payment endpoint contracts. See the [Payments guide](Payments.md) for Stripe setup, operational policies, and sandbox testing.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | [`/api/webhooks/stripe`](#stripe-webhook-verification) | Public; Stripe signature required | Verifies and persists a Stripe thin event, updates matching checkout and subscription state, records paid invoice benefits, attempts verified one-time product fulfillment, and processes provider-originated refunds and disputes. |
| `GET` | [`/api/admin/payments/checkouts/:id/status`](#stored-checkout-diagnostics) | Developer | Reads one local Checkout and its current Stripe Checkout Session for operational diagnosis; does not change payment state. |
| `GET` | [`/api/admin/payments/adjustments`](#provider-adjustment-review) | Admin | Lists configured-provider refund and dispute adjustments awaiting review. |
| `POST` | [`/api/admin/payments/adjustments/:id/debit`](#provider-adjustment-review) | Admin | Debits the full related token credit when the owner's wallet can cover it. |
| `POST` | [`/api/admin/payments/adjustments/:id/resolve`](#provider-adjustment-review) | Admin | Resolves an adjustment without debiting tokens. |
| `POST` | [`/api/admin/payments/refunds`](#application-initiated-refunds-and-cancellations) | Admin | Initiates an eligible full refund for a Checkout or membership invoice. |
| `GET` | `/api/admin/payments/operations` | Admin | Lists unresolved local voluntary-refund and membership-cancellation operations. |
| `POST` | `/api/admin/payments/operations/:id/resolve` | Admin | Records a manually verified provider outcome or leaves an operation in review. A confirmed invoice refund can trigger membership cancellation. |

### Stripe Webhook Verification

See [Payments](Payments.md) for setup and operational guidance.

- Method: `POST /api/webhooks/stripe`.
- Access: no app session; requires a valid `Stripe-Signature` header.
- Configuration: `NUXT_PAYMENTS_PROVIDER` selects the configured provider (currently only `stripe` is supported); requires `NUXT_STRIPE_SECRET_KEY` with a test-mode key and `NUXT_STRIPE_WEBHOOK_SECRET` from the Stripe sandbox endpoint or Stripe CLI.
- Request: sends the unmodified thin-event payload and Stripe signature header. Snapshot events are not accepted.
- Configuration: the Stripe SDK is pinned to 23.2.0 and requests use API version `2026-11-18.endive`. Configure a thin-event destination; for local forwarding use Stripe CLI 1.51.0 or newer with `yarn stripe:listen`, which forwards to the configured app `PORT`.
- Errors: `400` if the body or signature is missing or invalid; `503` if the Stripe test key or webhook secret is not configured.
- Response: `{ received, eventId, eventType, duplicate }` after signature verification and event persistence; duplicate deliveries are acknowledged with `duplicate: true`.
- Delivery contract: Stripe can deliver events more than once and out of order. Thin notifications are resolved against the latest provider resource; event IDs deduplicate delivery, while managers must still make effects idempotent by the underlying payment operation/resource. Do not infer event ordering from timestamps. Stripe recommends quick acknowledgement and asynchronous processing; this route currently processes inline, so any future early `2xx` response must follow durable event persistence.
- Side effects:
  - **Provider resources:** Retrieves the current Checkout Session, Invoice, InvoicePayment and related Invoice, or Subscription for supported events. The audit envelope retains the raw event type, related-object reference, and normalized provider-neutral resource snapshot when available.
  - **Checkout:** Marks a matching Checkout complete only when the current Session is paid, or expired only when Stripe reports expiration.
  - **Memberships and invoices:** Verified lifecycle events link subscriptions and persist invoices idempotently. Only currently paid invoices with a valid subscription line-item period advance the paid window; periods come from the matching line item, not the aggregate Invoice period. Paid invoices grant an idempotent stipend while token use is enabled; otherwise, the stipend is recorded as skipped with reason `token_use_disabled`. Duplicate events verify the expected stipend amount, interval, and applied/skipped status. Over-limit stipends are skipped and reported, not queued; failed invoices do not extend the paid window. Provider-confirmed cancellation marks a subscription canceled, while the scheduled task marks expired subscriptions overdue unless cancellation is scheduled.
  - **Token purchases:** Paid one-time Checkouts dispatch to `ProductManager`, which credits each item and quantity once from its stored fulfillment snapshot. Credits that exceed the wallet limit are deferred. Scheduled retries select eligible Checkouts through `CheckoutManager` and delegate fulfillment to `ProductManager`.
  - **Refunds and disputes:** Verified full refunds cancel pending one-time credits and debit credited tokens only if the wallet covers the full amount; otherwise, they enter admin review. Partial refunds and disputes require review without automatic debit, and pending Checkout credits stay paused while review is open. Invoice-adjustment evidence received before invoice payment is reconciled after invoice persistence. Adjustment decisions do not change membership status or future stipend eligibility.
  - **Audit history:** The schema-owned `checkoutStatusHistory` event records Checkout status changes in the same transaction. Managers record invoice, membership, and adjustment transitions in `paymentHistory`. No-op replays do not duplicate effects; `paymentEvent` remains the provider-event ledger.
- Source: [Stripe webhook route](../server/api/webhooks/stripe.post.ts), [payment service](../server/utils/payments/PaymentService.ts), [checkout manager](../server/utils/payments/CheckoutManager.ts), [payment event manager](../server/utils/payments/PaymentEventManager.ts), [refund manager](../server/utils/payments/RefundManager.ts), [subscription manager](../server/utils/payments/SubscriptionManager.ts), [product manager](../server/utils/payments/ProductManager.ts), [payment types](../shared/types/payments.ts), and [Stripe provider](../server/utils/payments/StripePaymentProvider.ts).
- Tests: [payment unit tests](../tests/unit/payments.unit.test.ts) cover provider delegation and normalized Checkout, Invoice, Subscription, refund, and dispute resources; [webhook signature tests](../tests/unit/payment-webhook.unit.test.ts) use locally generated signatures without network requests; [Stripe server tests](../tests/parallel/stripe.server.test.ts) cover lifecycle persistence, adjustment idempotency, out-of-order invoice reconciliation, wallet bounds, authorization, and audit decisions; [admin adjustment browser test](../tests/parallel/admin-payment-adjustments.browser.test.ts) covers review actions and responsive layouts.

### Stored Checkout Diagnostics

- Method: `GET /api/admin/payments/checkouts/:id/status`; `:id` is the record key of one local `checkout`.
- Access: developer role required.
- Errors: `401` for unauthenticated callers; `403` for other roles.
- Response: includes the local Checkout status and amount, plus the current test-mode Stripe Checkout Session status, payment status, correlation fields, and whether a local subscription record exists for a membership Checkout. A Checkout without a stored provider session is reported explicitly.
- Findings compare local state with the retrieved provider Session. Provider Session ID, local Checkout ID, mode, amount, and currency must match before the finding recommends retrying a webhook.
- Side effects: none. This route reads the local Checkout and retrieves its stored Stripe Session; it does not create synthetic events, change Checkout or membership state, fulfill purchases, grant benefits, or release reservations.
- When a matching provider Session is complete and paid but local state is incomplete, resend the original event from Stripe's webhook delivery tools so the existing signature-verifying webhook route processes it. Direct provider snapshots are diagnostic only and never replace signed events for canonical payment changes.
- Source: [route](../server/api/admin/payments/checkouts/[id]/status.get.ts), [payment service](../server/utils/payments/PaymentService.ts), [checkout manager](../server/utils/payments/CheckoutManager.ts), and [Stripe provider](../server/utils/payments/StripePaymentProvider.ts).
- Tests: [Checkout diagnostic server tests](../tests/parallel/stripe-checkout-diagnostic.server.test.ts) cover developer authorization and the read-only response; [payment unit tests](../tests/unit/payments.unit.test.ts) cover provider correlation and diagnosis findings.

### Provider Adjustment Review

| Method | Path | Access |
| --- | --- | --- |
| `GET` | [`/api/admin/payments/adjustments`](#provider-adjustment-review) | Admin |
| `POST` | [`/api/admin/payments/adjustments/:id/debit`](#provider-adjustment-review) | Admin |
| `POST` | [`/api/admin/payments/adjustments/:id/resolve`](#provider-adjustment-review) | Admin |

- Access: Admin for both decision routes; adjustments are scoped to the configured payment provider.
- Request: `POST /api/admin/payments/adjustments/:id/debit` and `POST /api/admin/payments/adjustments/:id/resolve` accept no body. The debit route atomically debits only the full related token credit when the owner's current wallet can cover it; a token Checkout's pending items are canceled in the same decision. The resolve route records an audited `admin_no_debit` resolution without changing the wallet.
- Response: `GET /api/admin/payments/adjustments` returns `ProviderAdjustmentReview[]`. Each row includes the adjustment ID, target type, owner display name and current token balance, adjustment kind and amount, credited token total, and review reason. Target record IDs, provider event IDs, pending token totals, and creation timestamps remain internal because the review UI does not need them. Both decision routes return `204` on success.
- Errors: `401` for unauthenticated callers; `403` for non-admin callers; `409` when a debit cannot be completed or an adjustment is no longer awaiting review. Unknown or other-provider adjustments are not exposed.
- Review and resolution do not alter membership status or future stipend eligibility. These routes handle provider-originated reversal review only; application-initiated voluntary refunds and member-requested cancellations are owned by Ticket 0200.
- Source: [admin adjustment routes](../server/api/admin/payments/adjustments/), [refund manager](../server/utils/payments/RefundManager.ts), and [Store payment review page](../app/pages/store/recovery.vue).

### Application-Initiated Refunds And Cancellations

| Method | Path | Access |
| --- | --- | --- |
| `POST` | `/api/store/purchases/:id/refund` | Authenticated Checkout owner |
| `GET` | `/api/profile/membership` | Authenticated |
| `POST` | `/api/profile/membership/refund` | Authenticated current membership owner |
| `POST` | `/api/profile/membership/cancel` | Authenticated current membership owner |
| `POST` | `/api/admin/payments/refunds` | Admin |

- Member Checkout refunds accept no body and use the stored Checkout owner, amount, and fulfilled token records. Admin refunds accept only `{ target }`, where the target is an eligible Checkout or membership invoice. A missing or non-string target or an undeclared field returns `400` before contacting the provider.
- `GET /api/profile/membership` returns the caller's current `pending`, `active`, or `overdue` membership with all invoices and `latestInvoiceId`, identifying the invoice with the newest billing period (`null` when there are no invoices); invoice-array order is unspecified. It returns `404` when no current membership exists. It is owner-scoped and remains available when new sales are disabled.
- Profile membership actions require no body. Cancellation resolves the caller's current membership and schedules cancellation at period end without issuing a refund or debiting tokens. Refund resolves that membership's newest invoice by billing period; the invoice must be eligible and the wallet must cover the full credited token amount. A successful full refund cancels immediately; pending or unsuccessful refunds do not.
- Purchase History passes `expectedInvoiceId` on refunds and `expectedMembershipId` on cancellations as optional query parameters. These are confirmation checks, not target selectors. Invalid IDs return `400`; if the current invoice or membership no longer matches, the request returns `409` before contacting the provider. Omitting these parameters preserves the existing behavior.
- Each user has one membership reservation across all offers. It is acquired when a membership Checkout is created and held through open/complete checkouts, pending/active/overdue memberships, and scheduled period-end cancellation. It is released only when the checkout fails or expires, or cancellation is confirmed.
- Refund and cancellation outcomes are persisted on the local payment adjustment before returning. Insufficient balance, ineligible targets, and operations requiring reconciliation return an error rather than reporting success.
- A successful direct membership-invoice refund immediately cancels the associated subscription and releases its local checkout reservation. `pending` and `requires_action` refunds keep the membership active until success is confirmed; `failed`, `canceled`, or unverified outcomes do not cancel it. Member-requested cancellation is separate and always schedules the end of the paid period; it does not initiate a refund or debit tokens.
- Stripe's `pending` and `requires_action` Refund states remain unresolved; only `succeeded` completes the operation. The local adjustment preserves `failed` and `canceled` as distinct terminal statuses; both restore the reserved token amount once, subject to the wallet cap.
- Retry/recovery requirement (Ticket 0200): within Stripe API v1's idempotency retention window, retries reuse the same operation-scoped key and exact request. The provider first searches for a Refund matching the stored PaymentIntent and operation metadata, so a Refund created before a lost response is reused before checking the Charge's updated `amount_refunded`. After the window, the service retrieves the stored Refund ID or searches by operation metadata, then verifies its amount, currency, PaymentIntent, and operation before updating local state. Unknown or unverifiable outcomes remain held for review; no replacement Refund is created after the window.
- Admin operation recovery lists local operations in review and records only an outcome the administrator has manually verified with the provider. The response is a discriminated `PaymentRecovery[]`: voluntary refunds include their amount/currency, owner wallet balance, token amount/reservation state, and payment/resource references; membership cancellations include their provider subscription/resource references, cancellation timing, and linked-refund status. Both include the operation ID, target type, owner display name, and reason when present. Target record IDs, operation status, duplicate reservation data, linked-refund target IDs, and timestamps remain internal because the recovery UI does not need them.
- `provider_succeeded` finalizes the local decision without a second wallet debit. A successful invoice refund can trigger an immediate membership cancellation request; it does not issue another refund. Confirmed refund failure or cancellation restores reserved tokens once when the wallet cap permits. For an invoice, it also changes any linked immediate cancellation in review to period-end. `no_action` leaves the operation in review without changing the wallet or membership.
- These endpoints remain available when new checkout or token-use capabilities are disabled. Recovery and verified payment processing are independent of new-sales gates.
- Source: [member Checkout refund route](../server/api/store/purchases/[id]/refund.post.ts), [profile membership routes](../server/api/profile/membership.get.ts), [profile membership cancellation route](../server/api/profile/membership/cancel.post.ts), [profile membership refund route](../server/api/profile/membership/refund.post.ts), [admin refund route](../server/api/admin/payments/refunds.post.ts), [admin operation recovery routes](../server/api/admin/payments/operations/), [payment service](../server/utils/payments/PaymentService.ts), [refund manager](../server/utils/payments/RefundManager.ts), and [cancellation manager](../server/utils/payments/CancellationManager.ts).
- Tests: [payment unit tests](../tests/unit/payments.unit.test.ts) cover provider-call orchestration, expired retry protection, cancellation fallback, and uncertain cancellation outcomes; [Stripe server tests](../tests/parallel/stripe.server.test.ts) cover invoice refund ownership and local operation recovery; [admin recovery browser tests](../tests/parallel/admin-payment-recovery.browser.test.ts), [purchase history browser tests](../tests/sequential/33-store-purchases.browser.test.ts), and [membership browser tests](../tests/sequential/35-store-memberships.browser.test.ts) cover the corresponding member and admin controls.

## Store Purchases

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/store/products` | Public, token-sales capabilities enabled | Lists the server-defined token package catalog. |
| `GET` | `/api/store/subscriptions` | Public, membership-sales capabilities enabled | Lists active membership offers from the Product catalog. |
| `GET` | `/api/membership/tiers` | Public | Lists the membership tiers available for gated publication posts. |
| `GET` | `/api/store/subscriptions/history` | Authenticated | Lists the caller's membership, invoice, stipend, refund, and cancellation history. |
| `GET` | `/api/store/purchases` | Authenticated | Lists the caller's product-backed checkouts, newest first. |
| `GET` | `/api/store/purchases/logs` | Admin | Lists the full purchase-history audit log across users, newest first. |
| `POST` | [`/api/store/checkout`](#token-store-checkout) | Authenticated, confirmed account, token purchasing enabled | Creates a server-priced checkout containing one or more token packages. |
| `POST` | [`/api/store/subscriptions/checkout`](#subscription-checkout-foundation) | Authenticated, confirmed account, membership purchasing enabled | Creates a server-priced recurring community membership Checkout Session. |
| `POST` | `/api/store/purchases/resume` | Authenticated, confirmed account, owned checkout | Resumes the caller's open product or subscription checkout. |
| `POST` | `/api/store/purchases/retry` | Authenticated, confirmed account, owned failed/expired checkout | Creates a fresh session for the caller's expired or failed product or subscription checkout. |
| `POST` | `/api/store/purchases/:id/expire` | Authenticated, confirmed Checkout owner | Requests expiration of an open product or subscription Checkout. |
| `POST` | `/api/store/purchases/:id/refund` | Authenticated Checkout owner | Initiates a full refund for an eligible completed Checkout. |

### Token Catalog

- Method: `GET /api/store/products`.
- Access: public when `payments.store.enabled`, `payments.products.enabled`, and `tokens.enabled` are true. Catalog reads remain available when checkout creation is disabled.
- Errors: `403` when a required sales capability is disabled.
- Response: `{ currency, offers }`, where `offers` contains active token Product records. Token amounts are read from each product's `fulfillment.tokens`; currency is deployment-wide and appears only at the catalog response root, not on Product records.
- Side effects: none. Seeded offers start as drafts and are not listed or purchasable until an administrator publishes them. The store page formats prices using the configured currency.
- Source: [catalog route](../server/api/store/products.ts), [product manager](../server/utils/payments/ProductManager.ts), and [store offers page](../app/pages/store/offers.vue).
- Tests: [Stripe server tests](../tests/parallel/stripe.server.test.ts) verify feature-gated catalog access and that draft seed products are not exposed in the public catalog.

### Membership Catalog

- Method: `GET /api/store/subscriptions`.
- Access: public when `payments.store.enabled` and `payments.subscriptions.enabled` are true. Catalog reads remain available when checkout creation is disabled; token use does not gate membership offers.
- Response: `{ currency, offers }`, where `offers` contains active `membership` Products with valid subscription billing and tier fulfillment.
- Side effects: none. Draft and archived membership Products are not listed.
- Source: [subscription catalog route](../server/api/store/subscriptions/index.get.ts), [subscription manager](../server/utils/payments/SubscriptionManager.ts), [product manager](../server/utils/payments/ProductManager.ts), and [Store offers page](../app/pages/store/offers.vue).
- Tests: [Stripe server tests](../tests/parallel/stripe.server.test.ts) verify membership feature gates and that seeded membership offers remain unavailable while they are drafts.

### Membership History

- Method: `GET /api/store/subscriptions/history`.
- Access: authenticated user.
- Response: an array of the caller's stored memberships with offer name, price, and billing interval; status and cancellation/expiry state; and all invoices with status, amount, currency, paid/period-end dates, and refund adjustment kind/status. `latestInvoiceId` identifies the invoice with the newest billing period (`null` when there are no invoices); invoice-array order is unspecified. Membership cancellation adjustment kind/status is included with each membership.
- Side effects: none. Subscription records are scoped to the authenticated user and configured payment provider. The response is based on persisted lifecycle records, not Checkout return parameters or `paymentHistory` audit entries.
- Store Offers uses this history to disable new membership checkout while the user has a pending, active, or overdue membership, matching the server-side reservation guard.
- Source: [membership history route](../server/api/store/subscriptions/history.get.ts), [subscription persistence manager](../server/utils/payments/SubscriptionManager.ts), and [purchase history page](../app/pages/store/purchases.vue).
- Tests: [Stripe server tests](../tests/parallel/stripe.server.test.ts) verify membership history is authenticated and owner-scoped; [membership browser tests](../tests/sequential/35-store-memberships.browser.test.ts) cover invoice details, direct invoice refunds, and membership cancellation controls.

### Token Store Checkout

- Method: `POST /api/store/checkout`.
- Access: authenticated user with the `confirmed` trait; `payments.checkout.enabled`, `payments.store.enabled`, `payments.products.enabled`, and `tokens.enabled` must all be true.
- Request: `{ items: [{ product, quantity }] }`, where `product` is an active token product ID returned by `GET /api/store/products`; provide one to four entries with positive safe-integer quantities no greater than 65,536. Price and fulfillment come from the server-owned Product.
- Errors: `400` for extra fields or unknown/inactive products; `404` for unknown or non-owned Checkouts during expiration; `405` for unsupported methods on `/api/store/checkout`; `409` if the aggregate quantity exceeds the wallet limit at request time or the Checkout is not open; `502` when the provider does not confirm expiration; `503` when provider configuration is incomplete or invalid.
- Default seed offers are draft versions for 1,024/2,048/5,120/10,240 tokens at 5/10/25/50 currency units (CA$ by default); an administrator must publish a version before it is offered. `NUXT_PAYMENTS_PROVIDER` selects the server-side provider; it defaults to and currently only supports `stripe`. `NUXT_PAYMENTS_CURRENCY` sets the deployment-wide currency.
- Response: the Stripe Checkout Session `{ id, url }`.
- Side effects: the route calls `PaymentService.createTokenCheckout`, which delegates server-owned token checkout preparation to `ProductManager`, then persists each product reference, type, fulfillment, name, price, and quantity with the deployment currency on Checkout before creating the provider session. Order items do not store currency. No wallet capacity is reserved for an open checkout. After a signature-verified event confirms the session is paid, `ProductManager` credits each token item and quantity once from its stored fulfillment snapshot if it fits. If intervening credits fill the wallet, the paid item remains pending with an audit entry; the scheduled `PaymentService` task selects eligible checkouts through `CheckoutManager` and retries fulfillment from the same snapshot.
- History: `GET /api/store/purchases` requires authentication and returns only the caller's product-backed checkouts; it remains available when checkout creation is disabled.
- Audit log: `GET /api/store/purchases/logs` requires the `admin` role and returns all `paymentHistory` events across users, newest first. It includes local checkout and membership transitions as well as token-credit and stipend outcomes; transition details record prior and next state, while fulfillment entries retain their token-specific details. Only admins see the Store Logs tab; each event's details can be expanded. These audit entries are not canonical checkout, invoice, or membership state.
- Resume: `POST /api/store/purchases/resume` accepts `{ checkoutId }` for an owned payment or subscription checkout. `PaymentService` performs the user/provider-scoped lookup and verifies the stored mode against Stripe. An open session returns its hosted URL; a complete session returns its verified status; an expired session is marked expired locally without creating a replacement.
- Retry: `POST /api/store/purchases/retry` accepts `{ checkoutId }` for an owned expired or failed payment or subscription checkout. Token purchases preserve the stored price, fulfillment, product reference, and currency, and recheck aggregate wallet capacity before creating a fresh session. Subscription retries preserve the stored membership snapshot and reservation rules. Retry requires locally valid provider configuration and returns `503` otherwise. Purchase History shows Retry only for failed Checkouts; explicitly expired Checkouts appear with resolved purchases without that action.
- Cancellation: `POST /api/store/purchases/:id/expire` accepts no body and works for either Checkout mode. The provider adapter verifies that the stored Checkout matches the Stripe Session before expiring an open session. A successful response is `{ status: "awaiting_provider_event" }`; local Checkout status and membership reservation remain unchanged until the signed `checkout.session.expired` event is processed.
- Checkout recovery requires a confirmed account and an owned checkout, but is not gated by checkout, Store, product-sales, or token-use settings. This preserves access to existing payment recovery when new sales are disabled.
- Source: [checkout route](../server/api/store/checkout.ts), [purchase history route](../server/api/store/purchases.ts), [purchase logs route](../server/api/store/purchases/logs.get.ts), [purchase history manager](../server/utils/payments/PaymentHistoryManager.ts), [resume route](../server/api/store/purchases/resume.post.ts), [retry route](../server/api/store/purchases/retry.post.ts), [Checkout expiration route](../server/api/store/purchases/[id]/expire.post.ts), [payment service](../server/utils/payments/PaymentService.ts), [checkout manager](../server/utils/payments/CheckoutManager.ts), [product manager](../server/utils/payments/ProductManager.ts), [payment types](../shared/types/payments.ts), [cart composable](../app/utils/cart.ts), and [Store pages](../app/pages/store.vue).
- Tests: [Stripe server tests](../tests/parallel/stripe.server.test.ts) cover capability gates, catalog and quantity validation, authenticated checkout, admin-only audit history, recovery while new sales are disabled, and authentication for Checkout expiration; [payment unit tests](../tests/unit/payments.unit.test.ts) cover multi-item server-priced checkout and owner-scoped cancellation, non-open restrictions, provider failures, and deferred local state; [Store cart browser tests](../tests/sequential/32-store-cart.browser.test.ts) exercise cart persistence, checkout, disabled-sale redirects, and receipt access; [purchase history browser tests](../tests/sequential/33-store-purchases.browser.test.ts) cover actionable-first grouping, separate item action rows, and cancellation for both Checkout modes; [Store logs browser tests](../tests/sequential/34-store-logs.browser.test.ts) cover expandable purchase-log details.

### Subscription Checkout Foundation

- Method: `POST /api/store/subscriptions/checkout`.
- Access: authenticated user with the `confirmed` trait; `payments.checkout.enabled`, `payments.store.enabled`, and `payments.subscriptions.enabled` must all be true. Token use does not gate membership checkout.
- Request: `{ product }`, containing an active membership Product returned by `GET /api/store/subscriptions`. Price, name, tier, and interval are server-owned.
- Offer: the active membership Product's configured price and interval, using the deployment currency from `NUXT_PAYMENTS_CURRENCY`.
- Response: the Stripe Checkout Session `{ id, url }`.
- Side effects: the route calls `PaymentService.createMembershipCheckout`, which delegates active-offer validation and snapshot preparation to `SubscriptionManager`, then persists a `subscription`-mode Checkout snapshot, including the product, type, fulfillment, and interval, before creating a Stripe Checkout Session. A unique reservation serializes membership checkouts across all offers per user while any creating, open, or completed Checkout or any pending, active, or overdue membership holds the user's slot. Period-end cancellation retains the reservation through the paid window. Checkout failure/expiry or confirmed membership cancellation releases it, allowing repurchase. Stripe remains test-mode-only; live-mode credentials and events are rejected.
- Errors: `409` while any creating, open, or completed Checkout or any pending, active, or overdue membership holds the user's slot; `503` when provider configuration is incomplete or invalid.
- Scope: Checkout completion does not create a membership entitlement. Verified subscription lifecycle events create the generic `subscription`; only verified paid invoices update the effective paid window. Paid invoices grant an idempotent token stipend only while token use is enabled; otherwise the stipend is skipped, recorded, and not queued. Refund, reversal, and dispute policies are documented in [Payments](Payments.md#refunds-reversals-and-disputes).
- History: `GET /api/store/purchases` returns product-backed checkouts of both modes, including subscription checkouts, but does not represent membership status. The Purchase History page also shows membership invoices and stipend outcomes from `/api/store/subscriptions/history`. Public profiles show only an active-member badge when allowed by the profile audience setting; admin-only `/store/logs` remains an audit view, not canonical membership state.
- Source: [subscription checkout route](../server/api/store/subscriptions/checkout.post.ts), [subscription manager](../server/utils/payments/SubscriptionManager.ts), [payment service](../server/utils/payments/PaymentService.ts), and [Stripe provider](../server/utils/payments/StripePaymentProvider.ts).
- Tests: [payment unit tests](../tests/unit/payments.unit.test.ts) verify server-owned Product snapshots and recurring provider mapping; [Stripe server tests](../tests/parallel/stripe.server.test.ts) verify authentication and feature gating, reject duplicate membership checkouts including concurrent requests, and allow repurchase after cancellation.

## Developer Operations

These routes are restricted to developers and cover database maintenance, scheduled-task monitoring, and diagnostics.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/developer/database/schema` | Developer | Reads the deployed database schema. |
| `POST` | `/api/developer/database/sync` | Developer | Applies pending database migrations. |
| `POST` | `/api/developer/database/replay` | Developer | Replays the current migration and returns its version. |
| `POST` | [`/api/developer/database/query`](#developer-database-query) | Developer | Executes a supplied SurrealQL query and records the query and results. |
| `GET` | `/api/developer/error` | Developer | Searches stored error diagnostics by request ID, status, or time range. |
| `GET` | `/api/developer/tasks` | Developer | Lists registered tasks, persisted pause state and run history, and local execution state. |
| `POST` | `/api/developer/tasks/:id/{pause,resume,stop}` | Developer | Persists recurring-run controls; graceful stop waits for work in this process. |
| `POST` | `/api/developer/tasks/:id/interval` | Developer | Saves the task interval and replaces its timer in the serving process. |
| `POST` | `/api/developer/tasks/:id/run` | Developer | Runs a task once through its normal callback path and records the developer and outcome; an already-running task returns a skipped result. |

### Scheduled Task Controls

- Methods: `GET /api/developer/tasks` lists tasks; `POST /api/developer/tasks/:id/{pause,resume,stop}` controls recurrence; `POST /api/developer/tasks/:id/interval` changes the interval; `POST /api/developer/tasks/:id/run` runs a task once.
- Access: all routes require an authenticated developer.
- Interval request: `{ intervalMinutes }` must be a whole number from 1 to 1440 (24 hours). This does not change whether the task is paused. Once the change is saved, the timer restarts and waits a full interval. A tick already in progress can finish under the usual pause and overlap checks.
- Response: the list and interval/pause/resume/stop routes return `ScheduledTask` data, including the persisted interval in milliseconds, durable pause state, optional local execution state, and nested run history. The run route returns its `ScheduledTaskRun` record. The UI estimates the next run from persisted timestamps and interval; run duration is derived from timestamps.
- Errors: `400` for invalid interval input; `404` when a task ID is not registered.
- Side effects: manual runs use the normal callback and overlap guard. Startup is skipped when any task run completed within the task interval; recurring runs then begin after a full interval from service start. Pause/resume records the latest actor and database control time. Run completion timestamps use the database clock; the UI derives duration and next-run estimates from persisted timestamps, so the estimate may differ from the restarted timer's schedule. Pause prevents future recurring executions but does not cancel in-flight work. Stop persists the paused state and waits for an in-flight execution on the serving process before returning.
- Scope: task definitions remain code-owned. Intervals default to ten minutes and, like pause state and the latest 100 runs, persist across restarts. App instances execute independently: an interval change replaces the serving instance's timer; other instances load the saved interval when they start. A stop cannot wait for work running in another instance, and run history does not identify an instance.
- UI: the developer-only **Developer > Tasks** page provides interval editing, manual run, and pause/resume controls.
- Source: [developer task routes](../server/api/developer/tasks/), [task service](../server/utils/repos/ScheduledTaskService.ts), [task manager](../server/utils/repos/ScheduledTaskManager.ts), and [scheduled-task schema](../server/assets/schema.surql).
- Tests: [scheduled-task server tests](../tests/parallel/developer-tasks.server.test.ts) cover persistence and developer authorization; [browser tests](../tests/parallel/developer-tasks.browser.test.ts) cover the controls.

### Developer Database Query

- Method: `POST /api/developer/database/query`.
- Access: authenticated developer.
- Request: only `{ query }`, a string containing SurrealQL.
- Response: `200` returns the database query result directly.
- Errors: `400` for an invalid body or a query targeting `developerQuery`, which cannot be queried through this route. Database errors are returned with developer-visible detail.
- Side effects: stores the submitted query and result in `developerQuery`. Audit-write failures are logged without replacing the query result.
- Source: [query handler](../server/api/developer/database/query.ts).
- Tests: [logging tests](../tests/parallel/logging.server.test.ts) verify that malformed SQL errors are detailed for developers; a successful-query audit test is not currently present.

## Feedback and Support

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/feedback/submit` | Authenticated, or anonymous when configured | Sends feedback to staff and attributes signed-in submissions to the caller. |
| `GET` | `/api/feedback` | Admin/developer | Lists feedback submissions and optional submitter details. |
| `POST` | `/api/feedback/:id/dismiss` | Admin/developer | Marks a feedback submission as dismissed. |

- Source: [feedback routes](../server/api/feedback/), [feedback manager](../server/utils/repos/FeedbackManager.ts).

## Route Fallback

The [catch-all API handler](../server/api/[...].ts) handles paths that do not match a feature route. It returns `400` with `There is nothing here.` as the status text and JSON `statusMessage`; the JSON `message` is empty. This fallback is not a feature endpoint and is excluded from the route-table path comparison.