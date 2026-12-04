# Ticket 0183: Persist User Display Names

## Status
- State: `Planned`
- Priority: `Medium`
- Next: Define display-name validation and fallback behavior.

## Goal
Make the Account page's Display Name field a persisted profile value, separate from the unique username. Show the display name on user-facing identity surfaces when set, while preserving the username as the account identifier.

## Requirements
- [ ] The Account page loads, saves, and resets the persisted display name independently of the username.
- [ ] Existing accounts without a display name continue to display their username.
- [ ] Profile and shared user identity surfaces prefer the display name when present without changing username-based URLs or uniqueness.
- [ ] Focused tests cover saving and reloading a display name, username independence, and the fallback for existing accounts.

## Tasks
- [ ] Define display-name validation, blank-value, and fallback behavior.
- [ ] Add the display name to the user model, storage, profile projections, and update API.
- [ ] Wire the Account page and user-facing identity components to the persisted value.
- [ ] Add focused API and UI coverage for updates, reset behavior, and fallback display.

## Notes
- The Account page currently initializes a `displayName` input but does not submit or reset it.

## Relevant Files
- app/pages/profile/account.vue
- app/components/system/tags/UserTag.vue
- server/api/profile/update.ts
- shared/types/index.ts
- server/assets/schema.surql
- server/assets/migrations/

## Progress Log
- 2026-12-04: Ticket created.
