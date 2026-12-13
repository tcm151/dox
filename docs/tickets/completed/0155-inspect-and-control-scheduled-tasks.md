# Ticket 0155: Inspect and Control Scheduled Tasks

## Status
- State: `Completed`
- Priority: `High`
- Next: `None`

## Goal
Give authorized operators visibility into registered scheduled tasks and safe controls to run, pause, resume, or stop them. Make each action's effect on in-flight work and future executions explicit.

## Requirements
- [x] Developers can inspect each task's stable ID and display name, interval, optional local running state, last execution result, and client-estimated next-run time.
- [x] Developers can trigger a task once through the normal manager path after confirmation; existing overlap guards and task-specific limits remain enforced, and failures are surfaced safely.
- [x] Developers can pause and resume recurring execution and request a graceful stop through the Developer API without silently abandoning in-flight work.
- [x] Each registered task persists its pause state and latest 100 nested run records across process restarts.
- [x] Run duration is derived from timestamps; persisted runs contain no instance identifier or redundant task/action fields.
- [x] Tests cover inspection and manual-run authorization, task status, execution, overlap, and safely surfaced failures.
- [x] Tests cover persistence, Developer authorization, pause/resume, and graceful stop.

## Tasks
- [x] Define stable task identities, observable status, startup/interval/manual run behavior, and process-local scope.
- [x] Persist task pause state and bounded run history through `ScheduledTaskManager`.
- [x] Separate database persistence in `ScheduledTaskManager` from execution orchestration in `ScheduledTaskService`.
- [x] Add Developer-only pause/resume and graceful-stop API controls while preserving startup execution and shutdown draining.
- [x] Add the Developer-tab task monitor with manual-run and pause/resume controls and Developer-only inspection/run APIs.
- [x] Add focused persistence/control tests and document the database-backed scope and operator behavior.

## Notes
- `ScheduledTaskService` assigns stable task IDs, runs each unpaused task at startup unless any run completed within its interval, prevents overlaps, and clears intervals while awaiting in-flight callbacks during application shutdown. Recurring runs begin after a full interval from service start; the UI derives display names from IDs and estimates next-run time from persisted timestamps and the configured interval, so its estimate may differ after a restart.
- Manual execution may have external effects, such as sending queued email or deleting expired media; controls must call the normal task path and preserve its own limits and safeguards.
- Task definitions remain code-owned, while each task's interval is persisted with the current schema default; interval configuration is deferred to Ticket 0226. Persistent pause state and nested run history are shared across process restarts, but each app instance executes independently and graceful stop is API-only, awaiting work in the serving process. The UI exposes pause/resume but no stop button because runs are brief. Force-cancelling an in-flight callback is out of scope.

## Relevant Files
- server/utils/ScheduledTaskManager.ts
- server/utils/ScheduledTaskService.ts
- server/plugins/01.startup.server.ts
- server/plugins/cleanup.ts
- server/assets/schema.surql
- server/assets/migrations/2026.8.0.surql
- shared/types/index.ts
- app/pages/developer.vue
- app/pages/developer/tasks.vue
- server/api/developer/scheduled-tasks/index.get.ts
- server/api/developer/scheduled-tasks/[id]/pause.post.ts
- server/api/developer/scheduled-tasks/[id]/resume.post.ts
- server/api/developer/scheduled-tasks/[id]/stop.post.ts
- server/api/developer/scheduled-tasks/[id]/run.post.ts
- tests/unit/scheduled-task-service.unit.test.ts
- tests/parallel/developer-tasks.server.test.ts
- tests/parallel/developer-tasks.browser.test.ts
- docs/Architecture.md
- docs/API.md

## Progress Log
- 2026-12-13: Simplified restart scheduling to skip startup when any run completed within the task interval, then wait a full interval after service start. Verified `yarn.cmd test --file scheduled-task-service.unit.test.ts` (9/9), `yarn.cmd typecheck`, and `git diff --check`.
- 2026-12-12: Completed database-backed scheduled-task controls while keeping the Developer page focused on pause/resume. Verified `yarn.cmd typecheck`, unit tests (7/7), Developer API tests (12/12), and browser tests (10/10) against a fresh test schema; these checks did not exercise the upgrade migration.
- 2026-12-12: Refined the shared contract around `ScheduledTask` and nested `ScheduledTaskRun`; database-backed history and Developer-only controls are in progress and require final validation.
- 2026-12-08: Added Developer-tab monitoring and confirmed manual runs with actor/outcome history. Verified manager unit tests (5/5), developer API tests (10/10), browser test (9/9), and `yarn typecheck`; pause/resume and graceful-stop controls remain.
- 2026-11-30: Ticket created.
