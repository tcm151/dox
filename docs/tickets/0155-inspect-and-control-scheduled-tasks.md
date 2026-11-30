# Ticket 0155: Inspect and Control Scheduled Tasks

## Status
- State: Planned
- Priority: Medium
- Next: Define task identity, pause/stop semantics, and process-local control scope before implementation.

## Goal
Give authorized operators visibility into registered scheduled tasks and safe controls to run, pause, resume, or stop them. Make each action's effect on in-flight work and future executions explicit.

## Requirements
- [ ] Authorized admins can inspect each task's stable name, interval, running/paused state, last execution result, and next scheduled execution.
- [ ] Admins can trigger a task once through the normal manager path; existing overlap guards and task-specific limits remain enforced, and failures are surfaced safely.
- [ ] Admins can pause and resume recurring execution and request a graceful stop without silently abandoning in-flight work.
- [ ] Task controls are scoped to a clearly identified app instance, and manual actions record the actor, task, action, and outcome without exposing secrets.
- [ ] Tests cover authorization, task status, manual execution, overlap, pause/resume, graceful stop, and surfaced failures.

## Tasks
- [ ] Define stable task identities, observable status, and the behavior of run, pause, resume, and stop.
- [ ] Add lifecycle controls to `ScheduledTaskManager` while preserving startup execution and shutdown draining.
- [ ] Add an admin-only interface and API for task inspection and controls.
- [ ] Add focused tests and document the process-local scope and operator behavior.

## Notes
- `ScheduledTaskManager` currently stores unnamed callbacks, runs each once during startup, prevents overlapping runs, and clears intervals while awaiting in-flight callbacks during application shutdown.
- Manual execution may have external effects, such as sending queued email or deleting expired media; controls must call the normal task path and preserve its own limits and safeguards.
- Assumption to verify: task controls are process-local, not coordinated across a multi-instance deployment. Force-cancelling an in-flight callback is out of scope unless the task contract supports cancellation.

## Relevant Files
- server/utils/ScheduledTaskManager.ts
- server/plugins/01.startup.server.ts
- server/plugins/cleanup.ts
- app/pages/admin.vue
- server/api/admin/
- docs/Architecture.md

## Progress Log
- 2026-11-30: Ticket created.
