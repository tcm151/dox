# Ticket 0135: OAuth Provider Registration and Login

## Status
- State: `Deferred`
- Priority: `High`
- Next: Choose the provider rollout and OAuth client-configuration model.

## Goal
Let people register and sign in to a ClassicForum instance with Google, Apple, or Microsoft accounts, while preserving existing password-based authentication.

## Requirements
- [ ] An operator-configured Google, Apple, or Microsoft identity provider can create a forum account and authenticate that account on later visits.
- [ ] Provider identities are uniquely associated with forum accounts; matching email addresses alone never silently link identities or merge accounts.
- [ ] An existing user can link a provider only through an authenticated forum session and a successful provider authentication.
- [ ] Provider callbacks validate the applicable OAuth/OIDC state, nonce, and PKCE protections, then establish a normal ClassicForum session without exposing provider secrets or tokens to the browser.
- [ ] Federated registration follows the same account-creation restrictions as password registration, and password registration and login continue to work.
- [ ] Provider client credentials are configured per installation, remain server-side, and unconfigured providers are not offered to users.

## Tasks
- [ ] Define provider configuration, account-linking and recovery rules, email handling, and required callback URLs.
- [ ] Add persistent provider-identity storage with uniqueness constraints and a versioned migration.
- [ ] Implement provider initiation and callback flows for Google, Apple, and Microsoft, and connect them to existing account and session workflows.
- [ ] Add provider sign-in and registration controls to the existing authentication UI while retaining password-based flows.
- [ ] Test callback validation, provider errors, duplicate identities, email collisions, account linking, session creation, and password-authentication regression.
- [ ] Document provider setup and secret configuration for instance operators.

## Notes
- Use OpenID Connect for identity where supported; OAuth authorization alone is not proof of a user's identity.
- Ticket 0133 is related: federated registration must respect any registration restrictions enabled by an instance, but it is not a prerequisite.
- Keep provider scopes limited to identity and profile data required for account creation and sign-in; do not retain provider tokens unless a documented feature requires them.
- The current requirement assumes provider credentials are configured per installation. For managed hosting, centrally managed OAuth client registrations may offer a simpler operator experience; choose the ownership model before implementation.

## Research Snapshot

Provider documentation reviewed on 2026-12-04. This is a comparison for later planning, not a provider or rollout decision.

### Common flow and account rules

- OAuth 2.0 authorizes access; OpenID Connect adds the ID token used to authenticate the user. Use the server-side Authorization Code flow with PKCE (S256), one-time state, and an OIDC nonce. Validate the token's signature, issuer, audience, expiry, and nonce using provider discovery/JWKS metadata. Do not use the implicit flow or treat an access token as proof of identity.
- Store an external identity by provider/issuer plus the OIDC `sub` subject, with a unique database constraint. Email is profile/contact data, not the identity key: it can be unavailable, change, or be a private relay address. Never auto-link or merge accounts because emails match; linking should require an authenticated forum session and a fresh successful provider sign-in.
- The current login path checks a password and then creates a normal forum session through `SessionManager`; the browser stores the forum's access token. The OAuth callback should finish server-side, map the verified provider identity to an account, and issue the same kind of forum session. Do not send provider tokens or client secrets to the browser or retain tokens when no external API feature needs them.
- `RegistrationManager.register` currently validates a password and handles public/request/invite restrictions, referral claims, account creation, and session creation. Federated registration must preserve those restrictions and account rules; it will need a shared registration-policy/account-creation path rather than bypassing policy or pretending to have a password.
- `package.json` has no OAuth/OIDC client dependency. Prefer evaluating a maintained server-side client library over hand-rolling the protocol; `openid-client` is one candidate, not a selection.

### Provider-specific considerations

- **Google:** Google's web sign-in is OpenID Connect. Operators need a Google Cloud project, OAuth client ID/secret, consent-screen configuration, and an exact registered redirect URI. A server flow exchanges a short-lived authorization code for an ID token. Request only identity scopes such as `openid email` and `profile` only if a display name is needed. See [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect).
- **Microsoft:** Microsoft Identity Platform supports OIDC discovery and the Authorization Code flow with PKCE. The app registration must match the intended audience: `common` supports both personal Microsoft accounts and work/school accounts when the app is registered for both; `organizations` is for work/school accounts, and `consumers` is for personal accounts. Redirect URIs must match registration. See [Microsoft OIDC](https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc), [supported account types](https://learn.microsoft.com/en-us/entra/identity-platform/supported-accounts-validation), and the [authorization-code flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow).
- **Apple:** Web setup requires a Sign in with Apple-enabled primary App ID, a Services ID, a developer-team private key, verified domains, and registered absolute return URLs. Apple documents that its web callback is an HTTP POST with form-encoded fields, so callback parsing and state binding need to handle that response mode. The name and `user` object are only returned the first time the person authorizes the app; persist any supplied name immediately. Users may choose an Apple private relay email, and sending email to relay addresses requires registering/authenticating outbound mail sources. These requirements make Apple more operationally involved than Google or Microsoft. See [Apple web setup](https://developer.apple.com/documentation/signinwithapple/configuring-your-environment-for-sign-in-with-apple), [web authorization response](https://developer.apple.com/documentation/signinwithapple/configuring-your-webpage-for-sign-in-with-apple.md), and [Private Email Relay](https://developer.apple.com/documentation/signinwithapple/communicating-using-the-private-email-relay-service.md).

### Project fit and decisions for later

- Self-hosted installs using per-instance credentials require each operator to create provider applications and register that instance's callback URLs. This is particularly restrictive for Apple, which requires registered domains and does not allow localhost/IP callback hosts. A managed-hosted deployment could instead use centrally owned provider apps and stable callback URLs, but then the platform owns credential rotation, provider-console setup, and account configuration. The current ticket does not choose between these models.
- Keep provider data minimal and optional. A provider might not supply email or a usable display name; define a safe account-completion path and collision behavior without weakening email uniqueness or registration restrictions.
- Before implementation, decide the first provider(s), Microsoft consumer/work-account audience, whether Apple is required at initial release, per-instance versus centrally managed client registrations, and user recovery behavior when an identity provider is unavailable or an account loses access.
- Security baseline: [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html), [OWASP OAuth 2.0 guidance](https://cheatsheetseries.owasp.org/cheatsheets/OAuth2_Cheat_Sheet.html), and the [openid-client project](https://github.com/panva/openid-client).

## Relevant Files
- app/components/system/Login.client.vue
- app/pages/register.vue
- app/utils/session.ts
- server/api/profile/login.ts
- server/api/user/register.ts
- server/utils/auth.ts
- server/utils/repos/RegistrationManager.ts
- server/utils/repos/SessionManager.ts
- server/utils/repos/UserManager.ts
- server/assets/schema.surql
- server/assets/migrations/
- shared/types/index.ts
- package.json
- tests/

## Progress Log
- 2026-12-22: Deferred to the backlog; provider rollout and client configuration remain undecided.
- 2026-12-04: Added an initial provider comparison, protocol baseline, and project-specific setup constraints; rollout and client-ownership decisions remain open.
- 2026-11-19: Ticket created.
