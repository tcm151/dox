# Ticket 0130: Verify SMTP And First-Upload Onboarding

## Status
- State: In Progress
- Priority: Medium
- Next: Obtain authorization for the scheduled-notification and first-upload checks, then record their delivery and media results.

## Goal
Verify the real operator/user journey from configured outbound mail to account confirmation, password recovery, and a first image publication. Complement existing API and spool tests with evidence that the supported deployment can deliver usable messages.

## Requirements
- [x] An approved registration request sends an email invitation that can complete registration.
- [x] An ordinary owned test account receives a real confirmation message, follows its correct public-origin link, and obtains confirmed status.
- [x] The login password-reset flow delivers a usable message for the intended identifier after the login form closes; reset completion and session invalidation retain their documented behavior.
- [ ] An eligible opted-in notification is delivered through the scheduled spool, while opted-out users receive no notification email and transactional mail remains independent of that preference.
- [ ] An unconfirmed account is denied the confirmed-only upload action and the confirmed account can complete an allowed image upload/publication within configured media/token limits.
- [ ] Missing/invalid SMTP configuration and a controlled delivery failure produce explicit operational evidence without false success claims or exposing credentials/tokens.
- [ ] Results identify the candidate version, deployment mode, redacted SMTP/provider setup, public-origin configuration, queue timing, and remaining limitations.
- [ ] Routine automated tests remain deterministic and do not send mail to real users; live delivery uses only approved recipients and owned content.

## Tasks
- [x] Review existing account, media, and email-spool coverage before defining the live checklist.
- [x] Verify registration request, approval, and registration through the email invitation.
- [ ] Validate transactional messages and link origins behind the intended reverse proxy/TLS setup.
- [x] Verify and fix the Login popup reset-request identifier and the confirmation link's incoming-query handling before signing off on the live flows.
- [ ] Exercise opted-in scheduled delivery and controlled failures without bypassing the worker's normal limits.
- [ ] Complete the confirmed-account image journey and clean up owned test content.
- [ ] Fix confirmed gaps in focused changes or link blocking work, then document operator SMTP troubleshooting and the actual results.

## Notes
- Ticket 0008 left live SMTP unverified. The owner confirms configured SMTP sends successfully locally and on production. Local confirmation and password-reset flows are now verified, but scheduled notification delivery, controlled failures, reverse-proxy/public-origin behavior, and first upload remain open.
- Automated account and email-spool tests cover confirmation-send failure, concurrency limits, retry state, and terminal delivery failure using isolated test fixtures; they do not prove real provider delivery.
- Confirmation security and resend limits remain under Tickets 0109 and 0110; media invariants remain under Ticket 0108.
- The Login popup snapshots the entered identifier before closing; the focused browser regression verifies that accepting the reset prompt creates a reset record for that account.
- The confirmation sender targets `/profile?confirmation=...`; profile middleware now processes the incoming route query. A focused signed-out browser regression verifies direct entry confirms the account.
- Pilot publication is complete in Ticket 0127. Live SMTP can also be validated on an unpublished candidate; the published release does not establish that email-dependent workflows are pilot-ready.
- The confirmation and reset email templates previously offered automated Report links whose query was not handled. Those false actions were removed; recipients can ignore unsolicited messages or contact configured support.
- Live delivery and deployment access require an execution-enabled environment and explicit authorization; this ticket does not authorize using other users' accounts or mailboxes.
- The isolated test runner directs SMTP to `127.0.0.1:1`; its successful email-flow tests verify application behavior, not provider delivery.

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
- server/assets/templates/confirm-account.html
- server/assets/templates/reset-password.html
- docs/Quickstart.md

## Progress Log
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
