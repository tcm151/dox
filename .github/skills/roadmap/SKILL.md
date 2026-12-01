---
name: roadmap
description: "Use when creating, editing, or reviewing docs/Roadmap.md, aligning roadmap milestones with releases, or grouping product work into future phases."
---

# Roadmap

Keep `docs/Roadmap.md` a concise, high-level milestone overview. Use this skill whenever the task changes or reviews the roadmap.

## Workflow

1. Read the current roadmap and the relevant architecture or release documentation.
2. Check the latest changelog/package version and current release or deployment evidence before describing what is published, deployed, or verified. Keep those states distinct.
3. Review active work and backlog themes with `yarn.cmd standup` when roadmap priorities or phase scope depend on ticket state.
4. Group related work by product outcome or milestone. Keep individual acceptance criteria, dependencies, and implementation details in ticket files.
5. Preserve useful completed milestones and update stale release, status, or success-metric language without implying unverified deployment or adoption.

## Conventions

- Never put ticket IDs, direct ticket links, or one-roadmap-entry-per-ticket lists in the roadmap.
- Avoid duplicating ticket scopes or dependency chains; describe the broader outcome the related work supports.
- Keep priorities and sequencing clear at the phase or theme level, and distinguish ongoing work from deferred expansion.
- Update this skill and the ticket-writing skill if the roadmap's scope or conventions intentionally change.

## Validation

- Search `docs/Roadmap.md` for ticket IDs, direct ticket links, and stale release versions.
- Run `yarn.cmd standup` when ticket status or phase scope was adjusted.
