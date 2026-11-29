# Ticket 0150: Fix Adaptive PagedTabstrip Labels

## Status
- State: `Completed`
- Priority: `Low`
- Next: None

## Goal
Make `PagedTabstrip` hide tab labels when its full links exceed the available viewport width. The compact strip should avoid horizontal overflow and restore labels when they fit.

## Requirements
- [x] When full tab labels do not fit the available width, adaptive compact mode hides the labels and the tab strip does not cause viewport-level horizontal overflow.
- [x] When the available width grows enough for the full labels to fit, the labels return and the strip recalculates its state on resize.
- [x] Regression coverage verifies label visibility and viewport overflow at narrow and wide widths.

## Tasks
- [x] Reproduce the overflow and trace adaptive width detection on `PagedTabstrip`.
- [x] Correct the adaptive behavior so labels hide only when needed and return when they fit.
- [x] Add focused browser regression coverage for narrow and wide viewport behavior.

## Notes
- Related responsive tab-strip work is tracked in Ticket 0139; coordinate validation without duplicating its broader mobile-layout scope.

## Relevant Files
- app/components/navigation/PagedTabstrip.client.vue
- app/plugins/directives.ts
- app/assets/scss/_layout.scss
- tests/parallel/

## Progress Log
- 2026-11-28: Recomputed adaptive width on resize; focused tests and shared-browser checks passed at 390, 400, 768, and 1280 CSS pixels.
- 2026-11-28: Ticket created.
