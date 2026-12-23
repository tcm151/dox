# Ticket 0284: Standardize Duration Values

## Status
- State: Planned
- Priority: Medium
- Next: Inventory duration values across the schema, API, and app, and identify which can use native SurrealDB durations.

## Goal
Use native SurrealDB `duration` values for fixed lengths of time wherever the database stores or compares them. Keep numbers at boundaries that require a specific unit, such as JavaScript timers.

## Requirements
- [ ] Record each duration value's current unit, default, bounds, and meaning of zero or unset. Convert fixed durations where practical and document the reason for each exception.
- [ ] Preserve the meaning of existing values on upgrade, including zero and unset values. Keep timestamps and calendar-based billing intervals distinct from fixed durations.
- [ ] Keep existing API and UI units unless a contract change is explicitly approved. Convert at the boundary rather than storing the same duration in multiple forms.
- [ ] Verify fresh defaults, upgrades from the previous release, migration replay, and affected workflows with representative values and boundary cases.

## Tasks
- [ ] Audit duration values, starting with scheduled-task intervals, invite expiry, moderation slow modes, and feed ranking windows.
- [ ] Prepare the schema and migration changes for review before changing application callers.
- [ ] Update affected queries, types, validation, and boundary conversions. Add focused regression tests and document the chosen representations.

## Notes
- Tickets 0185 and 0191 already use native durations for username changes and session expiry. Ticket 0226 adds scheduled-task interval controls; this follow-up should preserve those controls.
- Ticket 0280 benchmarks how Hot ranking reads its window. Changing the stored unit should not change ranking results.

## Relevant Files
- server/assets/schema.surql
- server/assets/migrations/
- server/utils/repos/DatabaseQuery.ts
- server/utils/repos/SettingsManager.ts
- server/utils/repos/ScheduledTaskManager.ts
- shared/types/index.ts
- shared/utils/Validator.ts
- docs/SurrealDB.md

## Progress Log
- 2026-12-23: Ticket created.
