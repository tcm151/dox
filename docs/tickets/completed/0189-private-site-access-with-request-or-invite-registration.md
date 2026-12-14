# Ticket 0189: `Private Site Access With Request or Invite Registration`

## Status
- State: `Completed`
- Priority: `Medium`
- Next: `None`

## Goal
Provide a reusable server-side session context for SSR and let an installation restrict site content to authenticated accounts, while preserving its configured request or invitation registration paths. Prospective users must be able to request access or complete a valid invitation without gaining anonymous access to protected content.

## Requirements
- [x] An administrator can enable private site access independently of the registration mode; the default preserves existing public access for fresh and upgraded installations.
- [x] When private access is enabled, unauthenticated users cannot view protected pages or retrieve protected content through server-rendered pages or APIs; authenticated users retain access subject to existing role checks.
- [x] SSR can resolve the existing session from an HttpOnly cookie and render the correct session-dependent response on the initial request; only a browser-safe session identity is hydrated, never the session token or cookie.
- [x] Browser API requests retain the existing `Authorization` bearer-token flow; the SSR cookie is not a general browser API credential.
- [x] The cookie follows the selected session across login, registration, and saved-profile switching, is cleared on logout for the matching session, and cannot restore expired or invalidated sessions.
- [x] The active identity is browser-wide; login, logout, and profile switching synchronize open tabs so their UI state matches the shared bearer token and SSR cookie.
- [x] Viewer-specific SSR output is not exposed through shared caching.
- [x] Login, password recovery, account confirmation, registration onboarding, and the public app-settings endpoint remain available anonymously as required.
- [x] Existing public, request, and invite registration behavior remains controlled by the registration mode; public mode still allows anyone to create an account.
- [x] Private access protects content APIs and media delivery while leaving static application assets available.
- [x] Server and browser tests verify SSR session resolution, private-access denial and access, cookie lifecycle, and request/invitation onboarding while private access is enabled.

## Tasks
- [x] Define and validate a persisted private-access setting with a backward-compatible public default.
- [x] Add a reusable HttpOnly SSR session context while retaining bearer authentication for browser API requests.
  - [x] Set or update the cookie after login, registration, and saved-profile selection.
  - [x] Clear only the matching active cookie on logout and reject expired or invalidated sessions.
  - [x] Hydrate only a safe session identity and prevent shared caching of personalized SSR output.
- [x] Define the anonymous landing, safe return destinations, and public informational-page exceptions with the owner.
- [x] Enforce the private-access policy consistently across page navigation, server rendering, APIs, and media delivery, while allowing necessary authentication, registration, and public settings routes.
- [x] Add regression coverage for private access, existing accounts, and request/invitation registration flows.
- [x] Update API and architecture documentation for the access policy and its anonymous exceptions.

## Notes
- Ticket 0133 added public, request, and invite registration modes while intentionally preserving public browsing; this ticket adds a separate site-access policy.
- Keep the configured registration mode authoritative. Private access restricts content, not account creation: public mode allows anyone to register, while request and invite modes retain their existing restrictions.
- Keep the app-settings endpoint public; settings are non-sensitive configuration needed by the public registration and onboarding UI.
- Keep login, password recovery, account confirmation, `/register`, and the registration APIs required by the selected mode available anonymously. Protect content APIs and CDN media routes.
- Ticket 0135 is related because future federated registration must respect the site's access and registration policies.

## Design Decisions
- Use the existing session identifier in an HttpOnly cookie as a reusable, request-scoped SSR session context. Private-site access is its first consumer, not its only potential use.
- Keep the current `Authorization` bearer-token flow for browser API calls. Do not add a generic cookie fallback to browser API authentication or move to cookie-only/BFF authentication in this ticket.
- Keep the session token and cookie out of rendered HTML and the Nuxt hydration payload. Hydrate only the minimal session identity: `id`, `name`, `roles`, and `traits`; load other profile data as needed.
- Keep `SessionManager` authoritative for session expiry and invalidation; the cookie lifetime must not extend the existing server session.
- Synchronize the cookie when a saved profile is selected. Logging out or removing a different saved profile must not clear the active session's cookie.
- Treat the active profile as browser-wide and synchronize session UI state across tabs so it agrees with the shared bearer token and cookie; independent tab identities are not in scope.
- Do not convert every CSR-only route to SSR as part of this ticket. Build reusable SSR identity support and verify it on a representative session-dependent SSR route.
- Personalized SSR output must not be exposed through shared caching.
- Use a dedicated `/access` landing page with sign-in and registration actions matching the configured public, request, or invite mode.
- After successful sign-in or registration, return to the originally requested same-site path if it remains accessible; reject external return targets and fall back to `/feed/home`.
- Keep About and support information public while protecting feeds and community content when private access is enabled. Health, static assets, public settings, and necessary authentication/onboarding routes remain public exceptions.

## Relevant Files
- app/app.vue
- app/components/system/Login.client.vue
- app/components/system/Navbar.client.vue
- app/components/system/UserManager.client.vue
- app/middleware/privateAccess.global.ts
- app/pages/access.vue
- app/pages/feed/home.vue
- app/pages/profile.vue
- app/pages/profile/confirm.vue
- app/pages/profile/reset-password.vue
- app/pages/admin/settings.vue
- app/pages/register.vue
- app/plugins/sessionStorage.client.ts
- app/utils/data.ts
- app/utils/session.ts
- docs/API.md
- docs/Architecture.md
- server/assets/migrations/
- server/assets/schema.surql
- server/middleware/privateAccess.ts
- server/types/
- server/utils/cookie.ts
- shared/utils/returnTo.ts
- server/api/profile/authenticate.ts
- server/api/profile/index.ts
- server/api/profile/login.ts
- server/api/profile/logout.ts
- server/api/profile/password/
- server/api/settings/[id]/index.ts
- server/api/registration/request.ts
- server/api/registration/validate.ts
- server/api/user/register.ts
- server/middleware/protection.ts
- server/routes/cdn/
- server/utils/auth.ts
- server/utils/repos/RegistrationManager.ts
- server/utils/repos/SessionManager.ts
- server/utils/repos/SettingsManager.ts
- shared/types/index.ts
- tests/sequential/02-registration.server.test.ts
- tests/sequential/20-account.browser.test.ts
- tests/sequential/29-registration.browser.test.ts
- tests/sequential/36-private-access.server.test.ts
- tests/sequential/37-private-access.browser.test.ts
- tests/parallel/navigation.browser.test.ts

## Progress Log
- 2026-12-14: Completed private request and invitation onboarding coverage, including post-registration SSR-cookie access after reload. `yarn.cmd typecheck` passed and `yarn.cmd test` passed all 681 tests.
- 2026-12-14: Implemented private-access middleware, SSR cookie lifecycle, safe session-identity hydration, browser-wide profile synchronization, and shared Access/navbar login routing; updated API and architecture docs. Access Login passes browser checks for empty and populated saved-profile states. Sequential validation still times out in request onboarding; one run also exposed an intermittent profile-switch save-body mismatch.
- 2026-12-14: Finalized SSR session design: the active profile is browser-wide with cross-tab UI synchronization, and SSR hydrates only `id`, `name`, `roles`, and `traits`. Began implementation with the private-access schema and migration.
- 2026-12-14: Selected the existing-bearer plus HttpOnly SSR-cookie approach as a reusable SSR session context, with private-site access as its first consumer. Chose a dedicated `/access` page, safe same-site return to the requested path with `/feed/home` fallback, and public About/support information. Cookie-only API authentication and migrating all CSR-only routes remain out of scope; saved-profile scope and safe session-identity hydration remain to decide.
- 2026-12-04: Chose SSR-readable cookie authentication alongside the existing bearer-token flow; confirmed public settings and public-mode signup remain available.
- 2026-12-04: Ticket created.
