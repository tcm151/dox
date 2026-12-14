# Ticket 0226: Configurable Scheduled Task Intervals

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Define supported interval bounds and the Developer configuration workflow.`

## Goal
Allow developers to configure scheduled-task intervals instead of relying on the shared schema default. Persist changes and apply them to active task timers safely.

## Requirements
- [ ] Developers can update a registered task's interval through an authorized API and the Developer interface.
- [ ] Interval values are validated against documented bounds and remain persisted across restarts.
- [ ] Updating an interval replaces the active timer without creating duplicate timers or overlapping executions.
- [ ] Tests cover authorization, invalid values, persistence, and runtime timer updates.

## Tasks
- [ ] Define interval bounds and the API/UI update workflow.
- [ ] Add interval update persistence and apply changes to active service timers.
- [ ] Add focused API, service, and browser tests and update the API documentation.

## Notes
- Ticket 0155 persists task intervals but initializes them to the schema default.

## Relevant Files
- server/utils/repos/ScheduledTaskManager.ts
- server/utils/repos/ScheduledTaskService.ts
- server/api/developer/scheduled-tasks/
- app/pages/developer/tasks.vue
- server/assets/schema.surql
- tests/unit/scheduled-task-service.unit.test.ts
- tests/parallel/developer-tasks.server.test.ts
- tests/parallel/developer-tasks.browser.test.ts
- docs/API.md

## Progress Log
- 2026-12-13: Ticket created.
