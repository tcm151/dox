# Ticket 0283: Reorganize Repository Skills and Instructions Index

## Status
- State: Planned
- Priority: Medium
- Next: Inventory repository skills and instruction files, then identify the longest, overlapping, and hardest-to-find guidance.

## Goal
Help agents find the right guidance for a task without loading unrelated material. Make long skills easier to navigate while preserving their existing workflows and safeguards.

## Requirements
- [ ] Review every repository skill and document which files should stay as they are, split into focused references, or consolidate overlapping guidance.
- [ ] Keep each skill's entry point concise, with clear triggers, mandatory steps, and links to focused references. Use folders where they make related material easier to find.
- [ ] Update the repository instructions with a task-based index that tells agents which skill to load, when it applies, and where to find supporting guidance.
- [ ] Preserve skill discovery, invocation names, required checks, and approval boundaries. Verify that links resolve and representative tasks lead to the right guidance.

## Tasks
- [ ] Map the current skills and instructions by task; identify duplicate guidance and choose the primary source for each topic.
- [ ] Split long skills where the material can be read independently. Keep mandatory workflow steps in the skill entry point.
- [ ] Update the instructions index and any cross-references affected by the new structure.
- [ ] Check discovery, relative links, and routing for representative tasks such as a UI fix, a schema change, and a release.

## Notes
- Scope is the repository's skills and instructions. Personal, plugin, and built-in skills are out of scope.
- Prefer keeping existing entry-point paths and invocation names. Add reference folders only where they improve navigation.

## Relevant Files
- .github/copilot-instructions.md
- .github/instructions/
- .github/skills/

## Progress Log
- 2026-12-23: Ticket created.
