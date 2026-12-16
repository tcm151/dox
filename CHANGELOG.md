# Changelog

ClassicForum uses `year.major.patch` versions. The current version is defined in `package.json`.

## [2026.8.1] - 2026-12-16

### Added
- Added a publication mode with a publication-focused Home feed, one publication per site, and support for multiple authorized authors with individual bylines.
- Added tier-based access for publication posts, links, galleries, and recordings, including author-written public excerpts. Paid access requires an account and verified active membership at the required tier; Stripe checkout remains test-mode-only.
- Added an administrator setup guide with community forum, conversation-first, and publication-first profiles.
- Added optional private-site access for signed-in users; registration modes remain independently configured.
- Added shared drafts for posts, links, threads, galleries, and recordings.
- Added fullscreen Markdown editing that preserves content and selection.
- Let thread authors recover from over-limit image selections without starting over.
- Added click-to-load YouTube and Streamable players on link previews and detail pages.
- Added configurable syntax highlighting for code.
- Added standard sharing metadata to post, thread, link, gallery, and recording pages.
- Added visible captions for non-empty inline post-image alt text.

### Changed
- Expanded appearance settings with independently configurable semantic colors and improved light/dark contrast.
- Made creation and edit dates more compact, with full dates available on hover.
- Made topic details and moderator actions easier to use on mobile.
- Made pinned content easier to recognize and collapse.
- Collapsed comment reply branches into a single panel.
- Kept the standard footer and About/Contact links available across feed and custom-feed pages.
- Made Developer error filters easier to use.
- Improved consistency across report, moderation, and content workflows.
- Upgrades preserve public site access and keep publication workflows disabled. Existing membership products are assigned to the Basic tier, and administrators are prompted to complete or skip the setup guide.

### Fixed
- Automatically remove empty topics when their last content is deleted or moved, unless moderators remain.
- Removed pins that point to missing content during upgrades and when content is deleted.

## [2026.8.0] - 2026-12-14

### Added
- Added Stripe checkout for self-hosted communities, with administrator-managed token and membership offers, a cart for multiple token packages, recurring memberships, and purchase histories. Checkout is limited to Stripe test mode, and purchases and membership rewards are completed only after payment is confirmed.
- Added member refund and cancellation options, administrator tools to review payment disputes and recover stalled refunds or cancellations, and the ability to cancel an open checkout.
- Added Developer tools to monitor and control scheduled tasks, kept task history across restarts, and preserved database-query history between visits.
- Made Linux installation and upgrades easier with guided setup and clearer service, backup, network, and recovery instructions.
- Added comparisons of community platforms and payment services to guide future development.

### Changed
- Let administrators turn Store, token use, token sales, and memberships on or off separately. The app now checks payment setup before enabling checkout and protects existing purchases and memberships when settings change.
- Made payment processing safer: repeated payment notices and retries do not duplicate purchases or rewards, and account deletion is blocked while payments need attention. Resolved payment history is kept.
- Changed token balances to a 256-token starting amount, referral and award rewards to 64 tokens, and media costs to one token per 32 KiB. During upgrades, existing balances are set to 256 and past media charges are adjusted; media charging remains optional.
- Made awards and common actions more consistent across posts, threads, links, recordings, galleries, and member profiles; improved navigation and action menus on smaller screens.
- Improved automated checks and safer test-account reuse, and clarified roadmap progress, setup, payment, and support guidance.

### Fixed
- Returned readers to the same place in a feed when they go back from a post or other content, and made saved-feed changes more reliable.
- Fixed the feed builder so member and topic choices load before they are shown.

## [2026.7.1] - 2026-12-04

### Fixed
- Prevented upgrade failures when legacy reports lack history or content references missing image records.

## [2026.7.0] - 2026-12-04

### Added
- Added self-hosted audio Recordings with private media staging, playback, threaded discussions, moderation, and feed discovery.
- Added thread image attachments with configurable per-thread limits, compact previews, and a full-screen viewer.
- Added an editor-based flow for composing thread quotes.

### Changed
- Made content previews keyboard-accessible links to their detail pages.
- Preserved feed sorting and position when returning from detail pages or voting.
- Refined administrator appearance controls and thread action menus.

### Fixed
- Prevented migrations from running twice during a database upgrade.
- Preserved the password-reset account identifier when its confirmation is deferred.
- Avoided blank entries when rendering configured contact emails.
- Standardized server HTTP errors without discarding existing error messages.

## [2026.6.8] - 2026-12-03

### Added
- Added public and private saved feeds with discovery, following, and editable filters.
- Added per-account defaults for the home feed, feed sorting, and comment sorting.
- Added administrator-managed site colors and light/dark defaults, with optional per-account color-mode preferences.
- Added a bounded hosting benchmark CLI and measured capacity guidance for operators.

### Changed
- Improved keyboard access and compact-screen behavior across navigation, feeds, editors, dialogs, and settings.
- Improved developer error and query-history diagnostics.

### Fixed
- Fixed feed scrolling.
- Fixed autocomplete menu placement.
- Fixed feed sorting at compact widths.

## [2026.6.7] - 2026-11-30

### Added
- Added public, request-based, and invitation-based registration modes with admin approval and invitation management.
- Added a paginated Topics feed with Hot, New, and Top sorting, plus moderator activity logs.

### Changed
- Improved account confirmation, password-reset, and scheduled notification flows, including safer message claiming and retries.
- Improved keyboard access and small-screen layouts across navigation, dialogs, editors, feeds, and content previews.
- Improved feed search filtering and developer error lookups; expanded operator guidance for installation, hosting limits, backups, and support.

### Fixed
- Restored signed-out password-reset links and improved handling of expired sessions and authentication errors.
- Corrected query-history scrolling, signed-out home-feed sorting, and image vote counts.
- Reduced noise from random 404 requests in developer error logs and refined crawler exclusions for private account and role tools.

## [2026.6.6] - 2026-11-25

### Added
- A new mutuals feed for users who follow each other.

### Changed
- Reporting workflows streamlined for moderators and admins.
- Adjust user preferences and filters for better organization.

### Fixed
- Clarified Node 24 version requirement.
- Improved animations and overall UX.
- Fixed issue with feed availability and failed refreshes.

## [2026.6.5] - 2026-11-19

### Added
- Added per-instance systemd service names, port-conflict checks, and Nginx proxy configuration generation to the Linux installer.
- Added query-free SSR route-resolution diagnostics for selected public routes.

### Changed
- Expanded browser-validation guidance and clarified deployment, proxy, backup, and restore instructions.

### Fixed
- Corrected draft ownership checks, post-editor initialization, topic follower-count refreshes, and archive/unarchive success messages.

## [2026.6.4] - 2026-11-18

### Added
- Added stable-release listing, checksum-verified upgrades, and rollback-aware cleanup commands to the Linux installer.
- Added server-side diagnostics for non-root requests that unexpectedly resolve to the root redirect, recording only the request ID, method, query-free path, and resolved path.

### Changed
- Updated operator and contributor guidance, including installation and support entrypoints, hosting limits, and a structured bug-report form.
- GitHub release publication now uses the unique dated changelog section matching the tag.

### Fixed
- Made feedback failures retryable without losing the draft, while preventing duplicate in-flight submissions.

## [2026.6.3] - 2026-11-18

### Added
- Added first-class link publications with URL metadata, previews, detail pages, and feed integration.
- Added published links to cross-content search by title and description, with a Links type filter and combined topic, author, and date filters. Search results preserve URL state and history, honor personal exclusions, and render through the shared content preview.
- Added independent user and topic mute/block controls, profile audience settings, and saved-content controls.
- Added URL-synced search filters and developer diagnostics for inspecting application and runtime information.

### Changed
- Enforced configured availability and validation rules across publishing, feeds, feedback, and voting; bounded discovery and inbox pagination.
- Refreshed stale feeds and inboxes after navigation, and restored feed position when returning from a content page.
- Expanded test-runner phases, focused execution options, failure summaries, and retained browser diagnostics.

### Fixed
- Made media cleanup retryable and transactional, preserving shared files and issuing ownership refunds only once across repeated or concurrent deletion.
- Validated email-confirmation tokens against their stored records and limited confirmation resends.
- Corrected feed sorting and prevented cancelled edits or stale preference requests from overwriting current account state after navigation, logout, or account switches.

## [2026.6.2] - 2026-11-12

### Added
- Added topic governance tools for locking topics, managing moderator rosters, editing current rules, and pinning posts, threads, and galleries at app or topic scope.
- Added per-topic posting cooldowns and report-priority thresholds, plus moderator controls for discussion locks and configurable slow mode across posts, galleries, comments, and thread items.
- Added NSFW and spoiler tags with community visibility defaults and personal show, mask, or filter preferences across feeds, search, previews, and detail pages.
- Added gallery comments and replies, and enabled reporting and moderation of comments in post and gallery discussions.
- Added account deletion choices to retain authored content under a deleted-user identity or remove eligible content while preserving discussion history.
- Added in-app and email notification preferences, with scheduled email delivery, configurable daily and batch limits, and retry handling. Email notifications are opt-in by default.
- Added browser integration tests for critical user workflows across editor, feed, moderation, topic, gallery, and discussion pages.

### Changed
- Migrated content relationships to native SurrealDB record references, including topic membership, post and gallery comments, and thread replies and quotes. Migration `2026.6.2` preserves existing relationships and their deletion behavior.
- Improved report and moderation workflows with comment-aware queues, clearer removed and locked states, owner-facing appeal context, and consistent result and empty states.
- Expanded Markdown editing and compact rendering across posts, replies, descriptions, and dense feed and preview contexts.
- Refined moderator, admin, inbox, feed, and gallery interfaces with clearer action feedback, filters, navigation, and responsive discussion layouts.
- Validated application settings before saving and added admin controls for moderation defaults and notification email delivery limits.

### Fixed
- Corrected the scheduled-email quota query to use SurrealQL's `COUNT()` function.
- Set new content visit counters to start at one.

## [2026.6.1] - 2026-10-29

### Added
- Added `installer.sh backup` for embedded database restore points.
- Added `installer.sh restore` to restore the latest verified embedded database backup.
- Added `installer.sh start` to start the configured app service.
- Added human-readable `installer.log` and `forum.log` files beside the shared `.env`.
- Added documented small-community anti-spam baseline recommendations.
- Added `install --no-service` for preparing disposable releases without systemd.
- Added a shared five-per-minute client-address limit across report submission routes.
- Added one report record per subject, retaining individual complaints and a shared moderation decision.
- Added the `2026.6.1` migration for the history-based report schema.
- Added in-app notifications when a user is approved to moderate a topic.

### Changed
- Restored embedded databases now match the target database ownership.

## [2026.6.0] - 2026-10-24

### Added
- Added user awards and saved subscriptions with profile controls and integration coverage.
- Added indexed full-text search for posts, threads, comments, and galleries, with exact phrase ranking and separate comment previews.

### Changed
- Moved the home-feed Hot score calculation into a shared SurrealDB function so it can be sorted and paginated server-side.
- Added a shared `feed` table view so New, Hot, and Top pagination sort globally before selected records are hydrated.
- Replaced home-feed cursor tokens with bounded numeric page pagination.
- Added galleries as first-class publications and feed items; migrated legacy public images into gallery records.
- Consolidated pending database updates into one versioned `2026.6.0` migration.

### Fixed
- Corrected thread deletion to remove topic back-references from `topic.threads`; the migration also rebuilds topic back-references from active content records.
- Removed feed-view aggregation so source score and visit updates do not depend on stale aggregate-group records.

## [2026.5.1] - 2026-09-28

### Added
- Added scoped implementation tickets for unfinished editor types and versioned database migrations.

### Changed
- Kept unfinished link, audio, video, and poll editors disabled by default and safely preview-only when enabled.
- Backfilled missing link, poll, and related feed settings during upgrades without overwriting existing choices.
- Updated roadmap markers to match the Production Quickstart, session revocation, notification preference, and referral hardening tickets.

### Fixed
- Made datasource authorization headers follow the current access token during refetches and session changes.
- Prevented the preview-only audio editor from accepting uploads that could charge tokens without a publication path.
- Hid preview controls on unfinished editor routes that do not provide preview content.
- Kept link and poll feed settings synchronized when their submission types are disabled.

### Security
- Removed preset default account credentials from environment templates. The installer now rejects partial configuration and placeholder passwords, and fresh databases require complete default account credentials before startup.

## [2026.5.0] - 2026-07-21

### Added
- Added package-owned application versioning with the Nuxt public runtime version read from `package.json`.
- Started this changelog and documented the `year.major.patch` release strategy.
- Added planning tickets for developer diagnostics and fullscreen editor viewport bounds.

### Changed
- Completed the editor shortcuts expansion ticket and cleaned up the markdown editor workflow.
- Moved lower-priority planning tickets into the backlog.
- Hid unsupported submission types while their editors remain unfinished.

### Fixed
- Fixed editor navigation links, incorrect documentation links, and a null handling issue found during editor cleanup.

## [2026.4.0] - 2026-04-13

### Added
- Added deployment and operations planning around Docker, embedded data paths, and production documentation.
- Added a broader roadmap and ticket set for moderation, security, operations, product, and contributor work.
- Added a Docker template and cleaned up example environment configuration.

### Changed
- Updated project branding and roadmap structure.
- Renamed media paths and removed unnecessary setup pieces from the deployment direction.

## [2026.3.0] - 2026-04-09 to 2026-04-12

### Added
- Added early support for more submission types, topic-specific reports, following feeds, improved notifications, and draft save shortcuts.
- Added media uploader handling improvements and moderator tooling improvements.
- Added safeguards around the developer query audit table.

### Changed
- Improved tab caching, dynamic sizing, query result tab display, and feed switching between popular and following views.

### Fixed
- Fixed compatibility issues and miscellaneous early UI/application cleanup items.

## [2026.2.0] - 2026-04-02 to 2026-04-06

### Added
- Added dedicated topic moderators, related topics, follower/following/topic pages, and topic enable/disable controls.
- Added safer media deletion planning and expanded the backlog of documented follow-up work.
- Added request IP handling and fallback behavior for missing data.

### Changed
- Improved the internal tabstrip, media path configuration, topic moderation UX, developer query experience, and active navigation state.
- Continued account migration cleanup and confirmation table updates.

### Fixed
- Fixed draft saving, deployment issues, missing default settings, account migration leftovers, and award token checks.

## [2026.1.0] - 2026-03-29 to 2026-03-30

### Added
- Migrated the project to the Nuxt 4 folder structure and began the account table migration.
- Added account migration planning, validation cleanup, and initial test-suite exploration.

### Changed
- Removed development environment bypasses and cleaned up after the folder migration.
- Improved error reporting, form styling, ordering, and client error visibility.

### Fixed
- Patched confirmation/referral risks and removed known security risks from the development flow.

## [2023.9.0] - 2023-12-01 to 2023-12-11

### Added
- Added `TopicField`, basic thread feeds, a thread editor, thread index page, and thread-focused mobile UX improvements.
- Added full-text search across posts, threads, and comments.
- Added contribution guide groundwork and CODEOWNERS.

### Changed
- Reorganized feed, topic, thread, and component structure for clearer shared list rendering.
- Improved post preview UX, migration handling, report UX, and database sync error reporting.

### Fixed
- Fixed schema download, migration, tree collapse, type hint, and cache edge cases.

## [2023.8.0] - 2023-11-03 to 2023-11-21

### Added
- Added a table sync system, basic topics display, misc developer page, toggle form component, cache system, active pins, and feed pin display.
- Added image display in feeds and improved the images feed with popup details, report, and delete actions.

### Changed
- Overhauled backend behavior for SurrealDB v1 standards and upgraded Nuxt/package dependencies.
- Standardized tags, fonts, previews, sorting methods, admin tabs, and window/image styling.
- Improved topic feeds, following/unfollowing, admin feedback, auth handling, and token/database connection cleanup.

### Fixed
- Fixed auth logic after SurrealDB updates, comment editing JSON, comment notification context, type imports, editor scrolling, and tag sizing.

## [2023.7.0] - 2023-07-20 to 2023-10-11

### Added
- Completed the backend query migration and added new developer pages.
- Added store/referrals, post awards, award notifications, forgot/reset password, post replies, settings pages, and admin pin management.
- Scaffolded messages and threads, added shared validation, and introduced backup typing and environment-specific backups.

### Changed
- Improved image display, page sizes, hints, store mobile layout, reply navigation, colors, tabstrips, feed ordering, and trending topic windows.
- Updated packages and removed outdated pipeline/deployment pieces.

### Fixed
- Fixed voting breakages, posting to the wrong table, positive vote overwrites, post fetching with reply targets, database error responses, animations, and editor border radius.

## [2023.6.0] - 2023-06-01 to 2023-07-14

### Added
- Added server-rendered markdown/highlighting work, codeblock rendering, chat and embedding experiments, knowledge-search groundwork, SEO image metadata, and transition animations.
- Added token-based image upload costs/refunds, post deletion, report screen improvements, rebuilt notifications, awards/saves in post lists, multiple feeds, and settings token display.

### Changed
- Upgraded Nuxt/packages, simplified datasources, improved mobile viewport behavior, profile refresh, notification reload behavior, and editor/post/comment layout responsiveness.

### Fixed
- Fixed SurrealDB version issues, middleware client behavior, window-height/page-height issues, report and notification flows, invalid date handling, and security flaws found during cleanup.

## [2023.5.0] - 2023-04-28 to 2023-05-18

### Added
- Finalized image typing and added support for multiple image formats including PNG and GIF uploads.
- Added reporting groundwork, post-editor image uploads, account confirmation email, deploy script, production file handling, and the initial README.
- Added DOMPurify sanitization, backup of important tables, elapsed time display, and saved feed filter type.

### Changed
- Moved settings toward the user page, consolidated styles, organized utilities, and moved request authentication into a shared utility.
- Switched image/email/runtime behavior to use environment variables and base URLs.

### Fixed
- Fixed upload SQL typos, file crumbs, delete directory handling, login cleanup, multiquery error checking, post image inclusion, comment hash links, production image issues, wrong confirmation email URL/subject, and editor title overflow.

## [2023.4.0] - 2023-04-11 to 2023-04-27

### Added
- Added feed datasource work, catch-all API routing, admin panel/tabs, feedback from error pages/navbar, feedback endpoints, error logging, file directory browsing, and SMTP email support.
- Added page views/SEO tracking, arrow-key pagination, post visit display, and follower endpoint work.

### Changed
- Upgraded SurrealDB/Nuxt pieces, reorganized layouts/colors/services, moved drafts into their own component, and converted topics into a table.
- Improved register, login, tag, feedback, mobile hint, code block, feed, and admin tab UX.

### Fixed
- Fixed editor topic display, image paths, missing environment logging, broken triggers, inline code styling, login failure messaging, time display, multi-code-block rendering, database wait-on-connect, feed regressions, filtering, edit-post parameters, and logout behavior.

## [2023.3.0] - 2023-03-23 to 2023-04-09

### Added
- Added markdown preview/highlighting, API docs, dark colors, database parameters, improved draft deletion/update, admin feedback direction, stars/saves groundwork, and preview/action icons.

### Changed
- Reworked login after a register breakage, upgraded packages, moved comments to the post endpoint, improved the home page, reorganized types/styles/session state, and adopted Luxon for dates.

### Fixed
- Fixed voting issues, feed refresh behavior, post reply display, and several style/layout regressions.

## [2023.2.0] - 2023-03-14 to 2023-03-22

### Added
- Added CI/deployment pipeline experiments, settings work, markdown preview planning, default component style imports, improved posting experience, markdown code block sanitization/styling, spinners, drafts, and notification improvements.

### Changed
- Upgraded Nuxt/packages, restructured API routes, improved query formatting, and refined app styling.

### Fixed
- Fixed undefined API route parameters, broken URLs, viewport overflow, and early deployment build issues.

## [2023.1.0] - 2023-02-02 to 2023-02-17

### Added
- Built the initial forum core with posts, comments, comment trees, topics, profiles, feeds, user pages, auth-backed database writes, following, editing posts, notifications, settings, voting, and trending topics.
- Added reusable date formatting, hints, feed components, topic/profile pages, and early public-beta preparation.

### Changed
- Updated Nuxt, renamed composables, moved API helpers, improved responsiveness, and refined time abbreviations and the mission statement.

### Fixed
- Fixed render timing, session token issues, abusive API paths, auth slowness, public database connection reuse, following button state, and signed-out follow behavior.