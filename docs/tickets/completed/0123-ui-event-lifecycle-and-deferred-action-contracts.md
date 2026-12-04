# Ticket 0123: UI Event Lifecycle And Deferred Action Contracts

## Status
- State: Completed
- Priority: Low
- Next: None

## Goal
Keep UI event payloads flexible while providing usable subscription cleanup. Ensure deferred confirmation actions retain the request values they were created to confirm.

## Requirements
- [x] UI event payloads remain flexible and untyped; publishers and subscribers do not require per-event payload contracts.
- [x] subscribe returns a usable disposer or subscription handle; component teardown can remove the exact listener without reconstructing an internal Event object.
- [x] Component-scoped listeners are disposed appropriately while intentional store/app-lifetime subscriptions remain available for their full lifetime.
- [x] Deferred popup actions capture required request values before transient form state is cleared or changed.
- [x] The login forgot-password confirmation sends the username that opened the popup, even after the login form closes.
- [x] Tests cover unsubscription/remount behavior, optional login prefill, authenticated-user events, and the deferred password-reset request value.

## Tasks
- [x] Add explicit subscription cleanup to the current event bus without changing its flexible payload behavior.
- [x] Wire cleanup for component-scoped listeners and preserve intentional app/store-lifetime subscriptions.
- [x] Capture the login reset identifier before closeLogin clears the form and audit analogous deferred actions.
- [x] Add focused subscription-lifecycle and browser regressions.

## Notes
- The event bus intentionally supports flexible, untyped payloads; do not add per-event payload contracts in this work.
- unsubscribe requires the exact internal Event object, but subscribe does not return it.
- This establishes a missing lifecycle API; the static review did not prove an existing navigation-related listener leak.
- Login.forgetPassword publishes an accept callback that later reads username.value, then immediately calls closeLogin, which clears that value.
- The password-reset fix should capture a snapshot; it does not require changing event payload types.
- Retain the current event ordering, login prefill behavior, and intentional application/store subscription lifetimes.

## Relevant Files
- app/utils/events.ts
- app/app.vue
- app/components/system/Login.client.vue
- app/components/system/UserManager.client.vue
- app/components/system/FeedOptions.vue
- app/components/system/TargetOptions.vue
- app/components/system/Reporter.client.vue
- app/pages/profile/misc.vue
- app/utils/session.ts
- app/utils/cache.ts
- app/utils/hints.ts
- tests/parallel/account-email.browser.test.ts
- tests/parallel/events.server.test.ts
- tests/parallel/

## Progress Log
- 2026-12-04: Completed event lifecycle and deferred-action handling. `yarn.cmd test` passed (392/392), `yarn.cmd typecheck` passed, and `yarn.cmd build` passed.
- 2026-12-03: Removed payload typing from scope to preserve flexible event usage; retained subscription cleanup and deferred action state capture.
- 2026-12-01: Returned to Planned to resume the Phase D2 UI-event typing and lifecycle work.
- 2026-11-17: Ticket created from the developer consistency review. Event lifetimes and password-reset behavior were inspected statically only.
