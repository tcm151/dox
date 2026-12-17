# Ticket 0178: Add Card and Compact Feed View Preferences

## Status
- State: Planned
- Priority: Medium
- Next: Define the Card and Compact layouts for posts and threads, and confirm where users can switch between them.

## Goal
Let users choose between the existing Card view and a denser Compact view for post and thread feed previews. Compact view uses a single thumbnail beside the text without taking away access to the full attachment set.

## Requirements
- [ ] Signed-in users can choose Card or Compact as a personal feed preference. The saved choice survives reloads and does not affect other users. Card preserves today's layout and remains the default for users without a saved choice and signed-out visitors.
- [ ] Compact post and thread previews use less vertical space. Previews with images show one right-aligned square thumbnail beside the text; previews without images do not reserve thumbnail space.
- [ ] Selecting the thumbnail opens a fullscreen viewer at that image and allows navigation through every attachment in original order without navigating to the content detail page. Existing content visibility rules still apply.
- [ ] Both views work at narrow viewport widths without horizontal overflow. The preference control and thumbnail buttons have accessible names and work with the keyboard.
- [ ] Focused tests cover the saved preference and default, both layouts, previews with and without images, and viewer navigation without triggering card navigation.

## Tasks
- [ ] Define the Compact layout and the feed surfaces where the preference applies, including whether the feed itself offers a quick switch.
- [ ] Add Card and Compact to the existing user preference flow, with validation and a Card default for existing accounts.
- [ ] Integrate the selected layout into post and thread feed previews. Reuse the fullscreen viewer and preserve content visibility, card navigation, and detail-page layouts.
- [ ] Add focused preference and browser coverage at desktop and mobile widths.

## Notes
- Ticket 0176 added the fullscreen viewer for thread attachments; reuse or generalize that behavior for post attachments.
- Ticket 0036 covers generated thumbnail assets. This ticket may use an available thumbnail URL, but does not require changing image storage or upload behavior.
- Initial scope is post and thread feed previews. Gallery previews, publication-specific layouts, and content detail pages are unchanged unless explicitly included during design.

## Relevant Files
- app/pages/profile/preferences.vue
- app/utils/settings.ts
- app/components/system/previews/PostPreview.vue
- app/components/system/previews/ThreadPreview.vue
- app/components/visualizers/ThreadImages.vue
- app/components/visualizers/ImageSlideshow.vue
- shared/types/index.ts
- server/assets/schema.surql
- tests/parallel/profile-preferences.browser.test.ts
- tests/parallel/feed-posts.browser.test.ts
- tests/parallel/thread.browser.test.ts

## Progress Log
- 2026-12-17: Expanded scope from a universal thumbnail change to a saved Card or Compact feed preference. Kept the thumbnail and fullscreen viewer behavior in Compact view.
- 2026-12-04: Ticket created.
