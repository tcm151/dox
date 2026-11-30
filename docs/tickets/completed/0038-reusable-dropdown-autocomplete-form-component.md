# Ticket 0038: Reusable Dropdown Autocomplete Form Component

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Create a reusable form dropdown/autocomplete component for typeahead selection flows, starting with topic selection and keeping the API suitable for a future mention picker.

## Requirements
- [x] `TopicField` uses a reusable autocomplete/dropdown component without losing topic validation, topic limits, or restricted-topic behavior.
- [x] The shared component supports controlled query text, filtered options/results, explicit `search` and `select` modes, mouse and keyboard selection, focus/blur behavior, and loading/empty states.
- [x] Search mode uses a native search input with a clear control and hides results when unfocused; select mode shows options on focus.
- [x] The component accepts plain string options when labels and values match, plus structured options when they differ.
- [x] The dropdown opens downward when its input is in the top half of the viewport and upward when it is in the bottom half; its border seam and corners invert with the direction.
- [x] The dropdown can optionally widen horizontally while remaining within the viewport.
- [x] The maximum visible option count defaults to 10 and is configurable.
- [x] The component API is general enough for a future mention picker but does not add mention persistence, parsing, or notification behavior.
- [x] The shared empty state uses the consistent text "No matching results." when there are no matching options.

## Tasks
- [x] Audit `TopicField`'s current matching dropdown behavior and identify the generic UI responsibilities.
- [x] Extract the existing dropdown into a reusable form component without adding new behavior.
- [x] Convert `TopicField` to use the reusable component while keeping topic domain rules in `TopicField`/`useTopicManager`.
- [x] Validate matching, the 10-option cap, mouse selection, and Enter-to-add.
- [x] Verify restricted-topic behavior remains in `TopicField`.
- [x] Add viewport-half flipping, with direction-specific dropdown styling owned by `Autocomplete`.
- [x] Add arrow-key selection with the same blue outline used for focused tabs.
- [x] Verify arrow selection and viewport-half flipping in the focused browser suite.
- [x] Reuse the component in feed search for topic selection and author username suggestions.
- [x] Simplify option mapping with plain string options while retaining structured label/value options.
- [x] Add loading/empty states and optional horizontal widening.

## Notes
- This ticket was split from Ticket 0011 after thread editor parity was completed.
- No completed post-side mention picker exists yet, so this ticket should build the reusable UI primitive without expanding into full mention workflow scope.
- Keep validation and domain decisions outside the reusable component; it should own rendering, option navigation, and selection mechanics.

## Relevant Files
- app/components/form/Autocomplete.vue
- app/components/form/fields/TopicField.vue
- app/pages/feed/search.vue
- app/utils/topics.ts
- tests/parallel/editor.browser.test.ts
- tests/parallel/search.browser.test.ts

## Progress Log
- 2026-11-29: Standardized the autocomplete empty-state text to "No matching results."; typecheck and focused editor/search browser suites pass.
- 2026-11-29: Completed loading/empty states, viewport-safe widening, restricted-topic verification, and search form-change behavior; typecheck and focused browser suites pass.
- 2026-11-29: Added search/select modes, string-option shorthand, and feed-search topic/author autocomplete; focused browser tests and typecheck pass.
- 2026-11-29: Added viewport-half flipping and arrow-key selection; the active option uses the blue outline used for focused tabs.
- 2026-07-21: Ticket created.