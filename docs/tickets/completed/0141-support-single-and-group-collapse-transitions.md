# Ticket 0141: Support Single and Group Collapse Transitions

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Allow `CollapseTransition` to animate either one child or multiple children without changing how existing single-child callers use it.

## Requirements
- [x] Existing single-child callers still get the same height animation, `mode`, and `speed` behavior without changing their markup.
- [x] In group usage, adding or removing multiple keyed children animates each affected item without remounting unaffected siblings, including when the group grows from empty or shrinks to one item or none.
- [x] Both usages clear temporary inline styles after transitions finish or are cancelled.
- [x] Short content with vertical padding or margins expands and collapses without snapping at the start or end.

## Tasks
- [x] Define how callers select group support while keeping single-child usage as the default.
- [x] Use Vue's `Transition` for single children and `TransitionGroup` for keyed groups, reusing the existing height animation hooks.
- [x] Document key requirements and which props apply to groups.
- [x] Add regression coverage for single-child behavior, changes in group size, and interrupted transitions.
- [x] Animate vertical margins and padding with height; cover short panels.

## Notes
- `group` selects `TransitionGroup` and requires unique keys on direct children.
- `speed` applies to both modes; `mode` applies only to single-child transitions.
- Keep collapsible details free of parent flex gaps so their spacing can transition with the panel.

## Relevant Files
- app/components/system/display/CollapseTransition.vue
- app/components/lists/Tree.vue
- app/pages/admin/logs.vue
- tests/parallel/editing.browser.test.ts

## Progress Log
- 2026-11-29: Simplified short-panel transitions to animate margins and padding and share cleanup hooks.
- 2026-11-29: Completed short-panel spacing transitions and verified the browser regression.
- 2026-11-29: Reopened to address snapping on short-height transitions.
- 2026-11-29: Added and verified opt-in keyed group transitions for comment trees while preserving single-child behavior.
- 2026-11-23: Ticket created.
