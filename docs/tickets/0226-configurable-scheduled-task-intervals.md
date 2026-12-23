# Ticket 0226: Configurable Scheduled Task Intervals

## Status
- State: In Progress
- Priority: `Medium`
- Next: Run the interval API, timer, and Developer Tasks browser tests in CI.

## Goal
Allow developers to configure scheduled-task intervals instead of relying on the shared schema default. Persist changes and apply them to active task timers safely.

## Requirements
- [ ] Developers can update a registered task's interval through an authorized API and the Developer interface.
- [ ] Interval values are validated against documented bounds and remain persisted across restarts.
- [ ] Updating an interval replaces the active timer without creating duplicate timers or overlapping executions.
- [ ] Tests cover authorization, invalid values, persistence, and runtime timer updates.

## Tasks
- [x] Define interval bounds and the API/UI update workflow.
- [x] Add interval update persistence and apply changes to the serving instance's timers.
- [x] Add focused API, service, and browser tests and update the API documentation.

## Notes
- Ticket 0155 persists task intervals but initializes them to the schema default.
- Developers can set intervals from 1 to 1440 whole minutes. The default stays ten minutes. The serving instance replaces the timer immediately; other instances read the new interval on startup.

## Relevant Files
- server/utils/repos/ScheduledTaskManager.ts
- server/utils/repos/ScheduledTaskService.ts
- server/api/developer/tasks/
- app/pages/developer/tasks.vue
- server/assets/schema.surql
- tests/unit/scheduled-task-service.unit.test.ts
- tests/parallel/developer-tasks.server.test.ts
- tests/parallel/developer-tasks.browser.test.ts
- docs/API.md

## Progress Log
- 2026-12-23: Added interval editing in Developer > Tasks, saving and replacing the timer without interrupting an active run. Added coverage for validation, persistence, the timer, and the editor. Tests have not run.
- 2026-12-13: Ticket created.
