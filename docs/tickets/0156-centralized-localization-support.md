# Ticket 0156: Centralized Localization Support

## Status
- State: Planned
- Priority: Low
- Next: Define supported locales, locale selection, and missing-translation behavior.

## Goal
Provide a central localization controller that returns user-facing text for an active supported language by a stable key, such as `local.text("some.key.action")`. This lets the app use localized copy without embedding per-language text in UI components.

## Requirements
- [ ] A central lookup API resolves stable text keys using the active locale and returns the corresponding localized text.
- [ ] All supported locales use the same keys, with translations maintained in centralized locale catalogs rather than duplicated lookup logic or component-specific language conditionals.
- [ ] In-scope user-facing text is retrieved through the localization controller.
- [ ] Missing keys and unavailable locales have consistent, documented behavior, covered by focused tests.

## Tasks
- [ ] Define the supported locale list, active-locale source, key naming convention, and missing-translation behavior.
- [ ] Implement the central localization controller and locale catalogs, with focused tests for locale-specific lookup and missing translations.
- [ ] Route in-scope user-facing text through the controller and verify supported locales provide the required keys.

## Notes
- The `local.text(...)` API shape is illustrative; settle the final name and locale-selection UX during implementation.
- The initial supported languages and scope of existing copy to migrate remain to be determined.

## Relevant Files
- TBD

## Progress Log
- 2026-11-30: Ticket created.
