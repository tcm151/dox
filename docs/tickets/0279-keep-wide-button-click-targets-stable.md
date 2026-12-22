# Ticket 0279: Keep Wide Button Click Targets Stable

## Status
- State: In Progress
- Priority: Medium
- Next: Check hover, press, and clicks near the edges of wide and compact buttons on phones and desktops.

## Goal
Keep wide buttons in place when people hover or press them, without introducing horizontal scrolling.

## Requirements
- [ ] Hovering over or pressing a wide button or button-styled link does not introduce horizontal scrolling at mobile or desktop widths.
- [ ] A pointer on the edge of a wide control before hover or press can still activate that control, not a neighboring action.
- [ ] Hover, keyboard focus, and press feedback remain distinguishable without destabilizing the click target. Any remaining motion respects the existing animation preference and reduced-motion behavior.

## Tasks
- [x] Identify the shared button rule that changes the control's bounds.
- [x] Replace the press transform with an inset ring without masking page overflow.
- [ ] Verify a full-width control and a compact control at mobile and desktop widths. Check scrolling and activation near the control's edge.

## Notes
- The shared button style scaled controls on press. The `.animate` utility is used by preview cards, not buttons, and is unchanged.
- For manual QA, try the wide sign-in and registration controls on the private-site access page and a compact action. Check hover and press separately, including keyboard focus and both motion settings.
- This ticket addresses interaction-induced movement, not the static text overflow tracked in Ticket 0263.

## Relevant Files
- app/assets/scss/_defaults.scss
- app/assets/scss/_elements.scss
- app/assets/scss/_animations.scss
- app/utils/settings.ts
- app/pages/access.vue

## Progress Log
- 2026-12-22: Replaced button scaling on press with a themed inset ring. The shared press rule no longer changes button bounds. Browser checks are pending.
- 2026-12-22: Ticket created.
