# Ticket 0189: `Private Site Access With Request or Invite Registration`

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Define the anonymous-access exceptions and unauthenticated user experience.`

## Goal
Allow an installation to make site content available only to authenticated accounts while preserving the configured request or invitation registration paths. Prospective users must be able to request access or complete a valid invitation without gaining anonymous access to the rest of the site.

## Requirements
- [ ] An administrator can enable private site access independently of the registration mode; the default preserves existing public access for fresh and upgraded installations.
- [ ] When private access is enabled, unauthenticated users cannot view protected pages or retrieve protected content through server-rendered pages or APIs; authenticated users retain access subject to existing role checks.
- [ ] Login and the onboarding endpoints required by the configured registration mode remain available anonymously, including access requests and invitation validation and redemption.
- [ ] Existing public, request, and invite registration behavior remains controlled by the registration mode and is not bypassed by the private-access policy.
- [ ] Server and browser tests verify anonymous denial, authenticated access, and request/invitation onboarding while private access is enabled.

## Tasks
- [ ] Define and validate a persisted private-access setting with a backward-compatible public default.
- [ ] Enforce the private-access policy consistently across page navigation, server rendering, and API responses, while allowing necessary authentication and registration routes.
- [ ] Add regression coverage for private access, existing accounts, and request/invitation registration flows.
- [ ] Update API and architecture documentation for the access policy and its anonymous exceptions.

## Notes
- Ticket 0133 added public, request, and invite registration modes while intentionally preserving public browsing; this ticket adds a separate site-access policy.
- Keep the configured registration mode authoritative. In particular, private access must not block request submission or valid invitation redemption when those modes are selected.
- Ticket 0135 is related because future federated registration must respect the site's access and registration policies.

## Relevant Files
- app/app.vue
- app/components/system/Login.client.vue
- app/middleware/
- app/pages/admin/settings.vue
- app/pages/register.vue
- docs/API.md
- docs/Architecture.md
- server/api/profile/login.ts
- server/api/registration/request.ts
- server/api/registration/validate.ts
- server/api/user/register.ts
- server/middleware/
- server/utils/RegistrationManager.ts
- server/utils/SettingsManager.ts
- shared/types/index.ts
- tests/sequential/03-registration.server.test.ts
- tests/sequential/24-registration.browser.test.ts

## Progress Log
- 2026-12-04: Ticket created.
