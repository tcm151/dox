# Ticket 0130: Verify SMTP And First-Upload Onboarding

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Verify the real operator/user journey from configured outbound mail to account confirmation, password recovery, and a first image publication. Complement existing API and spool tests with evidence that the supported deployment can deliver usable messages.

## Requirements
- [x] An approved registration request sends an email invitation that can complete registration.
- [x] An ordinary owned test account receives a real confirmation message, follows its correct public-origin link, and obtains confirmed status.
- [x] The login password-reset flow delivers a usable message for the intended identifier after the login form closes; reset completion and session invalidation retain their documented behavior.
- [x] An eligible opted-in notification is delivered through the scheduled spool, while opted-out users receive no notification email and transactional mail remains independent of that preference.
- [x] An unconfirmed account is denied the confirmed-only upload action and the confirmed account can complete an allowed image upload/publication within configured media/token limits.
- [x] Missing/invalid SMTP configuration and a controlled delivery failure produce explicit operational evidence without false success claims or exposing credentials/tokens.
- [x] Results identify the candidate version, deployment mode, redacted SMTP/provider setup, public-origin configuration, queue timing, and remaining limitations.
- [x] Routine automated tests remain deterministic and do not send mail to real users; live delivery uses only approved recipients and owned content.

## Tasks
- [x] Review existing account, media, and email-spool coverage before defining the live checklist.
- [x] Verify registration request, approval, and registration through the email invitation.
- [x] Validate transactional messages and link origins behind the intended reverse proxy/TLS setup.
- [x] Verify and fix the Login popup reset-request identifier and the confirmation link's incoming-query handling before signing off on the live flows.
- [x] Exercise opted-in scheduled delivery and controlled failures without bypassing the worker's normal limits.
- [x] Complete the confirmed-account image journey; retain the owned test gallery as testing evidence at the owner's request.
- [x] Fix confirmed gaps in focused changes or link blocking work, then document operator SMTP troubleshooting and the actual results.

## Notes
- Ticket 0008 left live SMTP unverified. The owner confirms configured SMTP sends successfully locally and on production. The owner later manually confirmed the remaining scheduled-notification, failure-handling, and deployment checks; see the latest progress entry.
- Automated account and email-spool tests cover confirmation-send failure, concurrency limits, retry state, and terminal delivery failure using isolated test fixtures; they do not prove real provider delivery.
- Confirmation security and resend limits remain under Tickets 0109 and 0110; media invariants remain under Ticket 0108.
- The Login popup snapshots the entered identifier before closing; the focused browser regression verifies that accepting the reset prompt creates a reset record for that account.
- The confirmation sender targets `/profile?confirmation=...`; profile middleware now processes the incoming route query. A focused signed-out browser regression verifies direct entry confirms the account.
- Pilot publication is complete in Ticket 0127. Live SMTP can also be validated on an unpublished candidate; the published release does not establish that email-dependent workflows are pilot-ready.
- The confirmation and reset email templates previously offered automated Report links whose query was not handled. Those false actions were removed; recipients can ignore unsolicited messages or contact configured support.
- Live delivery and deployment access require an execution-enabled environment and explicit authorization; this ticket does not authorize using other users' accounts or mailboxes.
- The isolated test runner directs SMTP to `127.0.0.1:1`; its successful email-flow tests verify application behavior, not provider delivery.
- A live scheduled notification reached the owner's mailbox three times and contained raw Markdown. The precise duplicate cause was not established. The spool now transactionally claims messages; post-acceptance status-write failures are logged and left `sending` rather than retried.
- The authorized local account displays the expected mailbox, and email notifications were already enabled; no preference change has been made.
- The approved post-fix test created one uniquely marked thread under Testing and one admin-authored reply containing a Markdown quote. The developer inbox displays the reply notification. The owner confirmed exactly one scheduled email arrived and its context link opened the expected reply. Remaining opt-out, transactional-mail, reverse-proxy/public-origin, and failure-handling checks were later manually confirmed by the owner.
- There is no UI to inspect or trigger scheduled tasks; Ticket 0155 tracks task visibility and controls.
- Notifications use a Markdown headline with a bold contextual item and blockquoted detail in the inbox. Emails render the headline and sanitized Markdown detail into the inline-styled template, use the headline as the subject, and include an allowlisted context URL based on `NUXT_PUBLIC_BASE_URL`. Actor-to-self notifications are suppressed. The email link does not contain a session token; signing in may still be required.
- Context-link routing consolidation across inbox, appeals, and report queues remains separately tracked in Ticket 0126.

## Relevant Files
- server/utils/email.ts
- server/utils/EmailSpool.ts
- server/api/profile/confirm/
- server/api/profile/password/
- server/api/image/upload.ts
- app/components/system/Login.client.vue
- app/pages/profile.vue
- app/pages/profile/confirm.vue
- tests/sequential/05-email-spool.server.test.ts
- tests/sequential/21-account.browser.test.ts
- tests/parallel/account.server.test.ts
- tests/parallel/account-email.browser.test.ts
- tests/parallel/media.server.test.ts
- server/utils/repos/NotificationManager.ts
- server/assets/templates/notification.html
- shared/utils/notifications.ts
- app/pages/inbox.vue
- tests/sequential/07-notifications.server.test.ts
- server/assets/templates/confirm-account.html
- server/assets/templates/reset-password.html
- docs/Quickstart.md

## Progress Log
- 2026-12-02: Per the owner's confirmation, the remaining scheduled-notification, opt-out and transactional-mail independence, missing/invalid SMTP and controlled-failure, proxy/public-origin, deployment-detail, and operator-guidance criteria were manually verified. The owner requested closure; no credentials or provider secrets were copied into this ticket.
- 2026-12-02: The owner confirmed the existing local gallery should remain as testing evidence; no content was deleted. The confirmed-account upload journey was already completed, and the task now records the approved retention outcome.
- 2026-12-02: The owner confirmed receiving one email from the scheduled notification service. Local `/api/health` reported app/database ready on version `2026.6.8`. `yarn.cmd test --sequential` passed (118/118), and `yarn.cmd test --file account.server.test.ts` passed (23/23); these validate isolated notification-preference and SMTP-failure behavior, not the intended deployment's proxy/public-origin settings or missing-SMTP configuration.
- 2026-11-30: The owner confirmed the normal worker cycle delivered exactly one post-fix notification and its context link worked. No resend was attempted. This verifies the count/link check only; the candidate version and deployment details, opt-out and transactional-mail independence, reverse-proxy/public-origin behavior, and controlled-failure evidence remain open.
- 2026-11-30: Restructured notification headlines and details to match the inbox layout: partially bold headline followed by blockquoted detail. Email rendering uses a sanitized Markdown headline, plain-text subject, sanitized detail inside the inline-styled template, and a human-readable context link label. Moderation approvals include the topic identifier. `yarn.cmd typecheck` passed; `yarn.cmd test --sequential` passed (115/115). These isolated tests verify app/template behavior, not live provider delivery; the normal-spool count and context-link check remain pending, and no resend was attempted.
- 2026-11-30: On the authorized local Nuxt development app `2026.6.7`, uploaded the repository's 417.8 KB `surrealdb-icon.png` and published gallery `cj828id51suf68uwgs0z` under Testing; the detail page rendered the image and description. The upload charged 178 tokens. The owner asked to leave this gallery for review, so it was not deleted. `yarn.cmd test --file account-email.browser.test.ts` passed (9/9 including setup); `yarn.cmd test --file media.server.test.ts` passed (16/16). The post-fix scheduled email and context-link check remain pending; no resend was attempted. The gallery detail emitted a non-blocking Vue `ContentVisibility` attribute warning.
- 2026-11-30: With explicit authorization, used the local development app and verified the developer account matched the approved mailbox with email notifications already enabled. Created one unique thread and one admin-authored reply containing a Markdown quote; the developer inbox shows the reply notification. The normal scheduled email awaits the worker cycle and owner mailbox verification. No settings were changed, and the fixture remains until its context link is checked; no resend was attempted.
- 2026-11-30: The owner corrected the profile display after switching accounts. The active `developer` account now shows the authorized mailbox and has email notifications enabled; no preference change was made. Preparing the one approved normal-spool notification test; no post-fix message has been queued yet.
- 2026-11-30: The owner authorized one post-fix scheduled-notification check. The active local session did not match the authorized mailbox, and saved profiles could not be confirmed as owner-controlled; no notification was queued or sent and no preference was changed. Waiting for the owner to switch the local app to the authorized account before proceeding.
- 2026-11-30: The owner reported that the live scheduled notification arrived three times and contained raw Markdown; the exact duplicate cause remains unconfirmed. Added transactional claims and redacted spool diagnostics, self-notification suppression, sanitized HTML/plain-text rendering, a public context link, and app-matching blockquote styling. `yarn.cmd typecheck` passed; notification tests passed within `yarn.cmd test --sequential` before the existing `12-search.server.test.ts` pagination failure (`more: true`, expected `false`). `yarn.cmd test --file media.server.test.ts` passed (16/16), covering confirmation-required upload access, token charging, serving, and cleanup. No post-fix live email was sent; real scheduled delivery, reverse-proxy/public-origin evidence, and the live first-upload journey remain open.
- 2026-11-29: The owner confirmed receiving the password-reset email and successfully completing the reset through the local development flow. The isolated browser test also verified token handling and session invalidation; scheduled notification delivery, controlled failures, and the first-upload journey remain open.
- 2026-11-29: Reset links now load the associated email through a token-validated, no-store endpoint and display it read-only. The isolated account-email browser test verified valid/invalid/used token handling, reset completion, and session invalidation (9/9 including setup); `yarn.cmd typecheck` passed. The test SMTP target is `127.0.0.1:1`, so live reset-email receipt and completion remain pending the owner's mailbox result.
- 2026-11-29: At the owner's request, submitted the password-reset request from the local development account and confirmed the app displayed its generic response and closed the prompt. The route returns that response even if SMTP delivery fails, so mailbox receipt and reset completion remain unverified; the owner will choose the new password. Session invalidation, scheduled notification, delivery-failure, and first-upload checks remain open.
- 2026-11-29: The owner confirmed opening the confirmation email and successfully confirming the account on local development. This verifies receipt, link use, and confirmed status for the local candidate; password reset, scheduled notification, delivery-failure, and first-upload checks remain open.
- 2026-11-29: After the owner confirmed invite receipt and account creation, requested account confirmation from the signed-in test account on local development. The app displayed `Confirmation sent! Expires in 15 minutes...`; mailbox receipt and link completion remain pending the owner. Reset, scheduled notification, delivery-failure, and first-upload checks remain open.
- 2026-11-29: The owner confirmed receiving the invitation, opening its link, and creating the account successfully on local development. This verifies delivery and redemption of the registration invite; confirmation/reset, scheduled notification, delivery-failure, and first-upload checks remain open.
- 2026-11-29: At the owner's request, sent an invitation through Admin > Registration on the local development app. The UI reported `Invitation email sent.` and showed the new invitation as `Invited` with an expiry; registration was not redeemed. Mailbox receipt and link validation remain with the owner, and confirmation/reset, scheduled notification, delivery-failure, and first-upload checks remain open.
- 2026-11-29: The owner authorized a local-development email check, but no message was sent because a loopback-only SMTP capture was not confirmed. `yarn.cmd test --file account-email.browser.test.ts` passed (9/9 including setup) against the test runner's isolated SMTP target at `127.0.0.1:1`; confirmation/reset link handling and session behavior passed, but live delivery remains unverified.
- 2026-11-29: Expanded Operator Help with SMTP/public-origin preflight guidance, the distinction between registration invitations and other mail flows, spool timing/limits, and safe handling of credentials and tokens. No live provider, account, or mailbox was used; delivery evidence and an authorized recipient remain outstanding.
- 2026-11-29: The owner manually verified the full registration request -> approval -> registration pipeline using email. Environment and candidate version were not recorded; confirmation/reset messages, scheduled notifications, delivery failures, and first-upload checks remain open.
- 2026-11-29: The owner confirmed configured SMTP delivery works locally and on production. This does not verify the app's specific confirmation/reset messages and links, scheduled notifications, controlled failures, or first-upload journey. Removed nonfunctional Report actions from both account-email templates. `yarn.cmd typecheck` passed, and `yarn.cmd test --file account-email.browser.test.ts` passed (1 selected test; 9/9 including setup). No real recipient or live provider settings were used in the test.
- 2026-11-29: Fixed the Login popup's cleared-identifier bug and the confirmation link's incoming-query handling; the focused browser test covers both, plus signed-out reset entry, cancellation, completion, and session invalidation. `yarn.cmd test --file account-email.browser.test.ts` passed (1 selected test; 9/9 including setup), and `yarn.cmd typecheck` passed. `yarn.cmd test --sequential` was blocked before reaching the account flow by the separate `12-search.server.test.ts` pagination assertion (`more: true` instead of `false`). Live SMTP, notification delivery, and first-upload validation remain open.
- 2026-11-28: The full test suite passed (271/271), completing the reset-flow prerequisite in Ticket 0140. Live SMTP delivery, notification scheduling, and the first-upload journey remain unverified.
- 2026-11-27: Source-traced the reset email template while fixing 0140: it emails both an `id` reset link and a `report` link the reset page never handles. The signed-out reset fix is implemented under 0140 but awaits a test run.
- 2026-11-27: Traced the Login popup and confirmation-link handoff in source. Neither direct confirmation nor actual message delivery was tested; Ticket 0140 still gates signed-out reset completion.
- 2026-11-23: Recorded signed-out password reset as a completion prerequisite. SMTP setup and other onboarding checks can proceed in parallel.
- 2026-11-18: Production inspection confirmed version `2026.6.3` at the published tag/commit and app/database readiness. It did not inspect SMTP configuration or exercise mail delivery or uploads; deployment mode and provider profile remain unknown.
- 2026-11-18: Reviewed the account and spool tests and reran `yarn.cmd test` (248/248 passed). These checks cover simulated SMTP failure and spool transitions only; live provider delivery, approved recipient mailbox, and confirmed-account onboarding remain unverified.
- 2026-11-17: Ticket created. SMTP, account actions, uploads, and publication were not executed.
