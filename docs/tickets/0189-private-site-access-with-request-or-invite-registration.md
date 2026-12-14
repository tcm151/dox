# Ticket 0189: `Private Site Access With Request or Invite Registration`

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Define the unauthenticated landing and return flow before implementing access enforcement.`

## Goal
Allow an installation to make site content available only to authenticated accounts while preserving the configured request or invitation registration paths. Prospective users must be able to request access or complete a valid invitation without gaining anonymous access to the rest of the site.

## Requirements
- [ ] An administrator can enable private site access independently of the registration mode; the default preserves existing public access for fresh and upgraded installations.
- [ ] When private access is enabled, unauthenticated users cannot view protected pages or retrieve protected content through server-rendered pages or APIs; authenticated users retain access subject to existing role checks.
- [ ] Server-side rendering can authenticate an existing session without removing the current bearer-token flow for browser API requests.
- [ ] Login, password recovery, account confirmation, registration onboarding, and the public app-settings endpoint remain available anonymously as required.
- [ ] Existing public, request, and invite registration behavior remains controlled by the registration mode; public mode still allows anyone to create an account.
- [ ] Private access protects content APIs and media delivery while leaving static application assets available.
- [ ] Server and browser tests verify anonymous denial, authenticated access, and request/invitation onboarding while private access is enabled.

## Tasks
- [ ] Define and validate a persisted private-access setting with a backward-compatible public default.
- [ ] Add an HttpOnly server-readable session cookie for SSR while retaining the existing bearer token for browser API requests; clear it on logout and prevent cookie-authenticated writes from bypassing CSRF protections.
- [ ] Enforce the private-access policy consistently across page navigation, server rendering, APIs, and media delivery, while allowing necessary authentication, registration, and public settings routes.
- [ ] Add regression coverage for private access, existing accounts, and request/invitation registration flows.
- [ ] Update API and architecture documentation for the access policy and its anonymous exceptions.

## Notes
- Ticket 0133 added public, request, and invite registration modes while intentionally preserving public browsing; this ticket adds a separate site-access policy.
- Keep the configured registration mode authoritative. Private access restricts content, not account creation: public mode allows anyone to register, while request and invite modes retain their existing restrictions.
- Keep the app-settings endpoint public; settings are non-sensitive configuration needed by the public registration and onboarding UI.
- Retain the current `Authorization` bearer-token flow for browser API calls and add an HttpOnly cookie so SSR can recognize the same session. Cookie-authenticated writes must remain CSRF-protected or require the bearer header.
- Keep login, password recovery, account confirmation, `/register`, and the registration APIs required by the selected mode available anonymously. Protect content APIs and CDN media routes.
- Ticket 0135 is related because future federated registration must respect the site's access and registration policies.

## Relevant Files
- app/app.vue
- app/components/system/Login.client.vue
- app/middleware/
- app/pages/admin/settings.vue
- app/pages/register.vue
- app/utils/data.ts
- app/utils/session.ts
- docs/API.md
- docs/Architecture.md
- server/assets/migrations/
- server/assets/schema.surql
- server/api/profile/login.ts
- server/api/registration/request.ts
- server/api/registration/validate.ts
- server/api/user/register.ts
- server/middleware/
- server/routes/cdn/
- server/utils/auth.ts
- server/utils/repos/RegistrationManager.ts
- server/utils/repos/SettingsManager.ts
- shared/types/index.ts
- tests/sequential/03-registration.server.test.ts
- tests/sequential/24-registration.browser.test.ts

## Progress Log
- 2026-12-04: Chose SSR-readable cookie authentication alongside the existing bearer-token flow; confirmed public settings and public-mode signup remain available.
- 2026-12-04: Ticket created.
