# ClassicForum Developer Roadmap

Marker legend: 🟥 `Not Started` | 🟦 `In Progress` | 🟨 `Blocked` | 🟩 `Done`

Effort legend: `S` (1-2 days), `M` (3-5 days), `L` (1-2 weeks)

Done means the listed work is complete, not that every release or deployment check has passed.
This is a milestone-level overview. Detailed implementation scope and dependency tracking are maintained in their source documents.

## Completed Work

### Phase A: Self-Hosting Basics

Goal: make self-hosting reliable, with embedded SurrealDB as the default and remote mode available for larger deployments.

#### A1. CI and Tests
- 🟩 Add GitHub Actions pipeline for install, type-check, build, and smoke tests. (`M`)
- 🟩 Add minimal server/API smoke tests for auth, post create, thread reply, and report flow. (`L`)
- 🟩 Add PR template + contribution checks (tests/docs checklist). (`S`)
- 🟩 Add browser-based UI integration suite for mounted pages, rendered markup, and user workflows. (`M`)

**Success metric**: every PR is validated by CI and critical flows have automated smoke coverage.

#### A2. Installation
- 🟩 Add `.env.example` with embedded defaults and remote-mode advanced examples. (`S`)
- 🟩 Add single “Production Quickstart” doc for a Linux VM service install, with embedded as the default and operator-managed reverse proxy/TLS. (`M`)
- 🟩 Add a SurrealDB user guide linking upstream documentation and documenting ClassicForum-specific database configuration. (`M`)

**Success metric**: clean machine setup to running app in <= 30 minutes.

#### A3. Security
- 🟩 Expand rate limiting coverage beyond auth endpoints to referral, reporting, and media uploads. (`M`)
- 🟩 Validate award tokens and prevent duplicate spending across user, post, and thread awards. (`M`)
- 🟩 Add referral abuse limits (cooldown/one-time constraints). (`M`)
- 🟩 Add security policy + responsible disclosure doc. (`S`)

**Success metric**: no known P0 abuse paths in auth/economy endpoints.

#### A4. Operations
- 🟩 Add [backup/restore runbook](Backups.md) for embedded and remote SurrealDB modes; isolated WSL restore and backup-first upgrade/recovery validation is complete. (`M`)
- 🟩 Add health/readiness endpoint docs and operator checks for embedded and remote profiles. (`S`)
- 🟩 Add release versioning + changelog process. (`S`)

**Success metric**: operator can recover data/service from documentation alone.

### Phase B: Moderation and Community Trust

Goal: make moderation decisions consistent, easy to review, and fair for small communities.

#### B1. Moderation Workflows
- 🟩 Ensure moderation queue/report triage is complete and documented. (`M`)
- 🟩 Add moderation action log/audit trail MVP (who, what, when, reason, target). (`L`)
- 🟩 Add appeal workflow MVP with status transitions and resolution notes. (`L`)

**Success metric**: moderation decisions are traceable end-to-end and can be appealed with predictable outcomes.

#### B2. Abuse Controls and Safety Defaults
- 🟩 Define anti-spam defaults (posting frequency, media limits, report thresholds). (`M`)
- 🟩 Expand rate limiting and abuse protections across moderation-adjacent write paths. (`M`)
- 🟩 Enforce feedback availability and configured anonymous submissions. (`M`)
- 🟩 Add configurable per-topic moderation defaults with documented recommended presets. (`M`)
- 🟩 Add content tagging and visibility policy controls (NSFW/spoiler defaults and user overrides). (`M`)

**Success metric**: operators can configure moderation defaults without changing code.

#### B3. Moderator and User Experience
- 🟩 Complete or hide remaining unfinished moderation and messaging workflows. (`M`)
- 🟩 Add user-visible moderation state where appropriate (locked content, appeal status, action context). (`M`)
- 🟩 Keep moderation and report result states consistent with awaited datasource conventions. (`M`)
- 🟩 Add conversation controls for lock/slow-mode/report handling across threads and comments. (`L`)

**Success metric**: moderation UX is understandable for both moderators and affected users.

### Phase C: Accounts, Discovery, and Publishing

Goal: finish the core account, discovery, and publishing workflows before expanding into other content types or advanced editor features.

#### C1. API Documentation and Error Logging
- 🟩 Publish the API endpoint inventory with auth requirements and response contracts. (`M`)
- 🟩 Add contract tests for high-risk routes (auth, moderation, media upload, vote/report). (`L`)
- 🟩 Add structured, redacted handled-error context and request correlation for API errors. Successful-request logging is deferred. (`M`)

**Success metric**: contributors can identify API contracts and evaluate changes to core routes against tested behavior.

#### C2. Account Safety and Personal Controls
- 🟩 Add account deletion choices for retaining authored content or removing it while preserving discussion history. (`M`)
- 🟩 Add revoke-other-sessions action, session expiry, and password-reset invalidation. (`M`)
- 🟩 Add user/topic block and mute controls with feed/search filtering and server-side action enforcement. (`M`)
- 🟩 Add save/unsave actions for eligible content with clear saved-state feedback. (`M`)
- 🟩 Enforce global and per-type voting availability in vote APIs. (`M`)
- 🟩 Align extra-option actions across supported content types while preserving authorization and intentional exceptions. (`M`)
- 🟩 Define account privacy controls and documented defaults, distinct from content visibility settings. (`S`)
- 🟩 Implement the agreed profile audience control for profile details, social data, and profile-feed aggregation. (`M`)
- 🟩 Add configurable email and in-app notification preference controls in user settings. (`M`)

**Success metric**: users can secure their accounts, manage core privacy and visibility choices, and control unwanted interactions without moderator intervention.

#### C3. Discovery and Inbox Reliability
- 🟩 Persist feed and comment sorting preferences across devices. (`S`)
- 🟩 Add search filters and URL synchronization for shareable discovery. (`M`)
- 🟩 Enforce configured availability for dedicated feeds and Home routes. (`M`)
- 🟩 Add curated feed presets built from topics, users, and content types. (`M`)
- 🟩 Audit existing inbox and notification workflows for consistent state, authorization, navigation, and test coverage. (`M`)
- 🟩 Refresh feeds and inbox after relevant changes and on new navigation when data is stale, without clearing loaded content. (`M`)
- 🟩 Restore signed-out password reset access and cancellation. (`M`)
- 🟩 Restore vote-state animation after confirming vote transitions retrigger the feedback. (`S`)

**Success metric**: feed and inbox state stays understandable and current, with shareable discovery and reliable polling as the baseline.

#### C4. Core Content Publishing
- 🟩 Complete thread editor parity with post editor for supported publishing, preview, validation, and upload workflows. (`M`)
- 🟩 Add first-class link publishing. (`M`)
- 🟩 Add link detail and feed integration after the foundation; it does not depend on optional metadata previews. (`M`)
- 🟩 Enforce server-side post/thread publishing rules and moderator request eligibility. (`M`)
- 🟩 Complete audio publication, then detail/feed/playback and cleanup. (`L`)

**Success metric**: core link and audio publishing paths are complete end to end, including visibility, moderation, feed integration, and media cleanup; deferred content types are not presented as supported workflows.

**Phase C exit criteria**: core account, discovery, inbox, link, and audio workflows are usable and tested; API contracts are documented; unfinished optional publishing paths remain disabled or clearly unavailable.

## Remaining Work

Completed items within partially finished phases remain marked green for context; the phases below focus on outstanding outcomes.

### Phase D: Release Verification and Early Adoption

Goal: verify the published pilot in production and make it easier for a small group of people to install and run ClassicForum on their own servers.

Prioritize problems that affect what pilot operators can install and use. Code consistency work can continue in parallel; optional product features are grouped in later phases.

The current published Linux x64 pilot is `v2026.8.0` (2026-12-14). The last documented production demo check was on `v2026.6.6`, so production alignment with the current release still needs verification.

#### D1. Security and Reliability
- 🟩 Fix media cleanup, confirmation-token validation, and confirmation-email rate limits without changing ownership or refund rules.
- 🟩 Apply mute/block filters consistently and limit discovery and inbox query sizes.
- 🟩 Keep requests tied to the correct account and discard cancelled edits.
- 🟩 Normalize mutation loading, error, and retry lifecycles across interactive workflows.

**Success metric**: known release-blocking defects are fixed, account data stays isolated, and tests cover failures and limits.

#### D2. Engineering Quality and Accessibility
- 🟩 Share useful request types between client and server, and accurately type query results, record references, and form state.
- 🟩 Reuse validation and error handling across client and server workflows.
- 🟩 Move substantive endpoint workflows and domain-owned data access into managers, keeping HTTP concerns and route-specific selection in handlers.
- 🟩 Refine dark-mode semantic colors and keep primary/accent colors independent from the light/dark contrast palette.
- 🟥 Type UI events, clean up subscriptions, and standardize record-context navigation.
- 🟩 Reuse owned, per-test account fixtures for parallel server tests.
- 🟩 Complete the keyboard accessibility baseline and semantic browser-selector audit.
- 🟩 Streamline automated regression coverage around durable behavior and critical contracts.

**Success metric**: core routes have clear type, validation, and manager boundaries; core UI workflows use accessible semantics and stable, focused browser tests.

#### D3. Operations, Releases, and Installation
- 🟩 Run the full test suite, including database migrations from the previous release.
- 🟥 Have an independent operator follow the Linux install guide on a clean supported host.
- 🟥 Rehearse remote SurrealDB backup and restore with representative data.
- 🟩 Test confirmation emails, password resets, and notifications with a real mail provider. Check that a confirmed account can upload images.
- 🟩 Publish the Linux x64 pilot archive with a matching source tag, checksum, and release notes.
- 🟩 Document the tested hosting profile, measured resource use, and known limits.
- 🟩 Inspect and control scheduled tasks, with bounded run history retained across restarts.
- 🟥 Let developers configure scheduled-task intervals safely.

**Success metric**: operators can verify the current release, install and recover the app using documented procedures, and understand its operational task behavior.

#### D4. Demo and Support
- 🟥 Recheck public demo navigation and rendering against the current release, and show only verified features.
- 🟩 Keep a concise introduction, representative examples, and clear Demo, Install, and Get Help links across public entrypoints.
- 🟩 Publish safe support and bug-reporting guidance, clear support limits, and an operator FAQ seeded with recurring questions.

**Success metric**: three external installations, with at least two still used for publishing or discussion after 30 days. Demo registrations or a server staying online do not count.

**Phase D exit criteria**: supported workflows are tested, downloads can be verified, installation and recovery instructions work, support limits are clear, and pilot feedback guides the next fixes. Keep test-mode-only and unfinished capabilities in Phases E–G distinct from supported production behavior.

### Phase E: Self-Hosted Payments and Community Funding

Goal: mature the delivered self-hosted payment foundation and make its limits and operational requirements clear before considering broader payment support.

#### E1. Self-Hosted Checkout and Memberships
- 🟩 Deliver test-mode Stripe Checkout for self-hosted token purchases and recurring memberships, with payment-confirmed fulfillment and idempotent accounting.
- 🟩 Provide configurable offers and capability controls, member purchase/refund/cancellation workflows, and administrator recovery tools.
- 🟥 Improve checkout and membership experiences with embedded forms, explicit action confirmations, and safe plan or renewal changes.
- 🟥 Publish operator policy for community funding controls and moderation implications.

The released integration is test-mode only and rejects live-mode keys. Live payments and managed-hosting Connect are unsupported; developer reconciliation and managed-hosting payment work remain deferred.

**Success metric**: self-hosted communities can exercise payment flows without unverified purchases or entitlements, and any broader payment use has separate operational and policy gates.

### Phase F: Community Migration and Knowledge

Goal: reduce adoption barriers for existing forums and support useful, community-governed knowledge and discussion workflows.

#### F1. Migration and Adoption
- 🟥 Validate an administrator-authorized migration path from one source, including core data mapping, account continuity, legacy-link handling, dry runs, and recovery.
- 🟥 Publish source-specific onboarding and cutover guidance only after a sanitized end-to-end rehearsal.

#### F2. Knowledge and Participation
- 🟥 Build topic-organized, owner-led wiki pages with member edit recommendations, linked ordinary discussions, and auditable page history.
- 🟥 Add standalone question-and-answer discussions with explicit accepted-answer authority and visible open/answered state.

Direct collaborative wiki editing remains deferred until the owner-led workflow and page history are established.

**Success metric**: one source has a reproducible, supportable migration path, and communities can maintain governed knowledge and question discussions without conflating them.

### Phase G: Broader Community and Product Expansion

Goal: expand community and creator capabilities based on pilot feedback while keeping unfinished workflows clearly distinguished from supported features.

#### G1. Trust and Moderation
- 🟥 Prioritize review-first quarantine and visibility workflows, keyword controls, and clearer topic-rule and rename history.
- 🟥 Strengthen thread-level moderation with chain-aware locks and server-bounded pagination.

#### G2. Discovery and Participation
- 🟥 Grow discovery around topics and people with guided onboarding, mobile topic navigation, clearer pin presentation, saved-user ranking, and configurable Hot ranking.
- 🟥 Improve participation with useful member controls and more dependable notification delivery.

#### G3. Creator Workflows
- 🟥 Improve authoring with shared drafts, side-by-side preview, find-and-replace, fullscreen editing, scheduled publishing, and thread quoting.
- 🟥 Support creator publications for single- or multi-author publishing, with shared membership tiers for gated content.
- 🟥 Add richer publishing and organization through polls, series and collections, and post/thread revision history.

#### G4. Media and Distribution
- 🟥 Start with thread image attachments and a fullscreen viewer, then expand media delivery through thumbnails, video upload/playback, and supported external embeds.
- 🟥 Add self-hosted podcast RSS, opt-in post emails for creator publications, and admin-curated community newsletters.

#### G5. Platform Maturity
- 🟥 Broaden platform fit through localization, external sign-in, and profile photos.

Global color and light/dark mode customization provide the appearance foundation.