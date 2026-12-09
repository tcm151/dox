# Ticket 0155: Inspect and Control Scheduled Tasks

## Status
- State: In Progress
- Priority: Medium
- Next: Define and implement process-local pause/resume and graceful-stop controls with explicit in-flight semantics.

## Goal
Give authorized operators visibility into registered scheduled tasks and safe controls to run, pause, resume, or stop them. Make each action's effect on in-flight work and future executions explicit.

## Requirements
- [x] Developers can inspect each task's stable ID and name, interval, running state, last execution result, and approximate next interval tick.
- [x] Developers can trigger a task once through the normal manager path after confirmation; existing overlap guards and task-specific limits remain enforced, and failures are surfaced safely.
- [ ] Admins can pause and resume recurring execution and request a graceful stop without silently abandoning in-flight work.
- [x] Task status and manual run records are process-local; manual actions record the actor, task, action, and outcome without exposing secrets.
- [x] Tests cover inspection and manual-run authorization, task status, execution, overlap, and safely surfaced failures.
- [ ] Tests cover pause/resume and graceful stop once those controls are implemented.

## Tasks
- [x] Define stable task identities, observable status, startup/interval/manual run behavior, and process-local scope.
- [ ] Add pause/resume and graceful-stop controls to `ScheduledTaskManager` while preserving startup execution and shutdown draining.
- [x] Add the Developer-tab task monitor and developer-only API for task inspection and confirmed manual runs.
- [x] Add focused tests and document the process-local scope and operator behavior.

## Notes
- `ScheduledTaskManager` assigns stable task IDs and display names, runs each task once during startup and at its interval, prevents overlaps, and clears intervals while awaiting in-flight callbacks during application shutdown.
- Manual execution may have external effects, such as sending queued email or deleting expired media; controls must call the normal task path and preserve its own limits and safeguards.
- Task status and history are process-local, not coordinated across a multi-instance deployment. Force-cancelling an in-flight callback is out of scope unless the task contract supports cancellation.

## Relevant Files
- server/utils/ScheduledTaskManager.ts
- server/plugins/01.startup.server.ts
- server/plugins/cleanup.ts
- app/pages/developer.vue
- app/pages/developer/tasks.vue
- server/api/developer/scheduled-tasks.get.ts
- server/api/developer/scheduled-tasks/[id]/run.post.ts
- tests/unit/scheduled-task-manager.unit.test.ts
- tests/parallel/developer-tasks.server.test.ts
- tests/parallel/developer-tasks.browser.test.ts
- docs/Architecture.md
- docs/API.md

## Progress Log
- 2026-12-08: Added Developer-tab monitoring and confirmed manual runs with actor/outcome history. Verified manager unit tests (5/5), developer API tests (10/10), browser test (9/9), and `yarn typecheck`; pause/resume and graceful-stop controls remain.
- 2026-11-30: Ticket created.
