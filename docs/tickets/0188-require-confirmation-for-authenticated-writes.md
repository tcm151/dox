# Ticket 0188: Require Confirmation For Authenticated Writes

## Status
- State: Planned
- Priority: Medium
- Next: Inventory authenticated mutations and define the minimal access, confirmation, and recovery exceptions.

## Goal
Provide a confirmation-required mode that blocks unconfirmed accounts from authenticated writes, rather than only selected community interactions. Working email delivery is required for this mode.

## Requirements
- [ ] The optional mode preserves current route-specific confirmation behavior when disabled.
- [ ] When enabled, all authenticated mutations require confirmation except the minimal operations needed for login, confirmation, and account recovery.
- [ ] Exceptions are explicitly enumerated; reads using POST are classified by behavior rather than blocked solely by HTTP method.
- [ ] The mode cannot be enabled without configured email delivery, and email failures are surfaced without silently bypassing confirmation.
- [ ] UI controls explain the confirmation requirement and provide access to confirmation/resend flows.
- [ ] Focused tests cover unconfirmed and confirmed accounts, representative write domains, exceptions, and missing email configuration.

## Tasks
- [ ] Audit authenticated endpoints, including account management, session operations, admin tools, and background-client mutations; define and review the exact exception list.
- [ ] Define email-configuration validation and behavior if delivery fails after the mode is enabled.
- [ ] Add and probe any required settings schema and migration, then stop for schema review.
- [ ] Implement shared enforcement and consistent UI feedback after schema approval.
- [ ] Add focused policy tests and document email prerequisites and operator recovery.

## Notes
- The user selected all authenticated writes, not just public community interactions.
- Email delivery is required in this mode; an automatic bypass or manual-confirmation fallback is not the selected policy.
- Preserve the ability to authenticate, confirm, and recover access without an interaction-policy dead end.

## Relevant Files
- server/utils/auth.ts
- server/utils/repos/SettingsManager.ts
- server/api/profile/confirm/send.ts
- server/api/profile/confirm/index.ts
- server/middleware/
- app/pages/admin/settings.vue
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/
- docs/API.md

## Progress Log
- 2026-12-04: Ticket created.
