# Ticket 0217: Protect Payment Integrity During Account Deletion

## Status
- State: `In Progress`
- Priority: `High`
- Next: `Implement the deletion and wipe guards per the reviewed schema policy, then add focused tests.`

## Goal
Prevent account deletion or data wiping from orphaning payment records or removing evidence needed for unresolved disputes and recovery. Preserve payment history and block deletion while disputes or other payment operations remain unresolved.

## Requirements
- [ ] Account deletion and account wipe reject with an explicit conflict while the user owns an unresolved provider dispute or payment operation; the account and payment evidence remain unchanged.
- [ ] Deleting a user never leaves retained payment records with dangling ownership or payment references.
- [ ] Resolved payment history has an explicit retention or anonymization outcome that preserves required audit and provider evidence without destructive cascades.
- [ ] Fresh-schema and upgrade behavior enforce equivalent reference and deletion rules, with migration replay verified.
- [ ] Automated tests cover deletion and wipe attempts with unresolved disputes, resolved history, and retained payment records.

## Tasks
- [x] Inventory payment-owned references and classify which operation states block deletion versus which historical records may be retained or anonymized.
- [x] Prepare schema and migration changes for the approved deletion policy, using `REFERENCE ON DELETE REJECT` or another suitable rule where appropriate.
  - [x] Probe fresh schema, upgrade from the previous released schema, and migration replay with representative payment records.
  - [x] Present only schema and migration changes for review; wait for explicit approval before changing application code or tests.
- [ ] After schema approval, update account deletion and wipe workflows to enforce the policy without deleting payment evidence.
- [ ] Add focused server tests for rejected deletion, retained payment records, and the approved resolved-history behavior.

## Notes
- Ticket 0219 tracks cross-workflow payment finalization and depends on this ticket for account deletion and wipe integrity.
- Ticket 0198 owns provider-originated reversals and dispute review. Ticket 0200 owns application-initiated refund and cancellation operations and their recovery.
- Both `AccountManager.deleteAccount` and `AccountManager.wipeAccount` delete the user record. Required payment links such as `checkout.user` and `subscription.checkout` currently have no deletion policy.
- Do not use blanket cascades that remove provider event evidence, financial history, or records needed for dispute and recovery workflows.
- Account deletion should not be blocked for resolved historical records unless the approved retention policy requires it; define a safe anonymization or retention path where deletion remains allowed.

## Relevant Files
- server/utils/repos/AccountManager.ts
- server/api/profile/account/delete.ts
- server/api/profile/account/wipe.ts
- server/assets/schema.surql
- server/assets/migrations/
- tests/parallel/account.server.test.ts
- tests/parallel/stripe.server.test.ts
- docs/tickets/completed/0198-membership-lifecycle-and-provider-originated-reversals.md
- docs/tickets/0200-application-initiated-refunds-and-membership-cancellations.md

## Progress Log
- 2026-12-11: Resumed after payment-manager cleanup through Ticket 0216 completed; implementation remains pending under this ticket. Cross-workflow release readiness is tracked by Ticket 0219.
- 2026-12-10: Paused account deletion and wipe guards to resume the ongoing payment-manager cleanup.
- 2026-12-10: Ticket created.
