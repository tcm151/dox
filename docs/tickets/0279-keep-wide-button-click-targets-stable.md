# Ticket 0279: Keep Wide Button Click Targets Stable

## Status
- State: Planned
- Priority: Medium
- Next: Reproduce the issue on a wide button near the viewport edge and identify whether hover, press, or both trigger the movement.

## Goal
Keep wide buttons from causing horizontal scrolling or moving out from under the pointer as people try to click them.

## Requirements
- [ ] Hovering over or pressing a wide button or button-styled link does not introduce horizontal scrolling at mobile or desktop widths.
- [ ] A pointer on the edge of a wide control before hover or press can still activate that control, not a neighboring action.
- [ ] Hover, keyboard focus, and press feedback remain distinguishable without destabilizing the click target. Any remaining motion respects the existing animation preference and reduced-motion behavior.

## Tasks
- [ ] Identify a reproducible control and trace the shared and component-specific styles that affect its rendered bounds.
- [ ] Fix the responsible transform or transition at the narrowest shared layer without masking overflow on the page.
- [ ] Verify a full-width control and a compact control at mobile and desktop widths. Check scrolling and activation near the control's edge.

## Notes
- Check hover and press separately. The shared `.animate` utility translates on hover, while the base button style scales on press; either can move a control near a viewport edge.
- This ticket addresses interaction-induced movement, not the static text overflow tracked in Ticket 0263.

## Relevant Files
- app/assets/scss/_defaults.scss
- app/assets/scss/_elements.scss
- app/utils/settings.ts

## Progress Log
- 2026-12-22: Ticket created.
