# Ticket 0130: Verify SMTP And First-Upload Onboarding

## Status
- State: In Progress
- Priority: Medium
- Next: Obtain approval to use an owned test account and recipient on the configured local candidate, then verify confirmation/reset delivery and links.

## Goal
Verify the real operator/user journey from configured outbound mail to account confirmation, password recovery, and a first image publication. Complement existing API and spool tests with evidence that the supported deployment can deliver usable messages.

## Requirements
- [x] An approved registration request sends an email invitation that can complete registration.
- [ ] An ordinary owned test account receives a real confirmation message, follows its correct public-origin link, and obtains confirmed status.
- [ ] The login password-reset flow delivers a usable message for the intended identifier after the login form closes; reset completion and session invalidation retain their documented behavior.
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
- Ticket 0008 left live SMTP unverified. The owner confirms configured SMTP sends successfully locally and on production; this establishes transport availability, not these confirmation/reset/notification flows, their public links, or first upload.
- Automated account and email-spool tests cover confirmation-send failure, concurrency limits, retry state, and terminal delivery failure using isolated test fixtures; they do not prove real provider delivery.
- Confirmation security and resend limits remain under Tickets 0109 and 0110; media invariants remain under Ticket 0108.
- The Login popup snapshots the entered identifier before closing; the focused browser regression verifies that accepting the reset prompt creates a reset record for that account.
- The confirmation sender targets `/profile?confirmation=...`; profile middleware now processes the incoming route query. A focused signed-out browser regression verifies direct entry confirms the account.
- Pilot publication is complete in Ticket 0127. Live SMTP can also be validated on an unpublished candidate; the published release does not establish that email-dependent workflows are pilot-ready.
- The confirmation and reset email templates previously offered automated Report links whose query was not handled. Those false actions were removed; recipients can ignore unsolicited messages or contact configured support.
- Live delivery and deployment access require an execution-enabled environment and explicit authorization; this ticket does not authorize using other users' accounts or mailboxes.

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
