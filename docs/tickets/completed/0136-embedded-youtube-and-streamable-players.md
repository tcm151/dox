# Ticket 0136: Embedded YouTube and Streamable Players

## Status
- State: `Completed`
- Priority: `High`
- Next: None

## Goal
Let readers play supported YouTube and Streamable links within ClassicForum's link detail and preview surfaces, while preserving safe fallbacks to the original destination.

## Requirements
- [x] Recognized YouTube and Streamable video links display responsive embedded players on link detail pages and link previews.
- [x] Embed URLs are generated only from validated, supported provider hosts and video identifiers; provider-supplied HTML and arbitrary iframe URLs are never rendered.
- [x] Third-party player content is loaded only after an explicit reader action, and unsupported or unavailable embeds retain a working link to the original destination.
- [x] Player controls and activation are keyboard accessible, and unrelated link previews continue to render as before.
- [x] Focused tests cover supported URL forms, invalid or spoofed hosts, fallback behavior, and rendering on detail and preview surfaces.

## Tasks
- [x] Define supported YouTube and Streamable URL forms, player activation UX, and fallback behavior.
- [x] Add a strict provider URL parser that derives trusted embed URLs without accepting arbitrary iframe markup.
- [x] Integrate responsive, click-to-load players with the shared Link preview and detail experiences.
- [x] Add focused unit and browser coverage for URL parsing, accessibility, provider failures, and unaffected non-video links.

## Notes
- Completed Ticket 0040 extracts link metadata but does not render video players; completed Ticket 0041 provides the Link detail and feed surfaces.
- Deferred Ticket 0046 explicitly places rich external video embeds with link previews; hosted video uploads and playback remain out of scope here.
- Recognized YouTube URLs use `youtube.com/watch?v=ID`, `youtu.be/ID`, `youtube.com/shorts/ID`, or `youtube.com/embed/ID`; Streamable URLs use `streamable.com/ID` or `streamable.com/e/ID`. Only exact provider hosts and valid video IDs are accepted.
- A native keyboard-accessible activation button loads the provider iframe on demand. The original destination remains available before and after activation.

## Relevant Files
- app/components/system/ExternalVideoPlayer.vue
- app/components/system/previews/LinkPreview.vue
- app/pages/link/[id].vue
- shared/utils/externalVideo.ts
- tests/unit/external-video.unit.test.ts
- tests/parallel/link-video.browser.test.ts

## Progress Log
- 2026-12-16: Implemented strict provider URL parsing, responsive click-to-load players, original-link fallback, and focused unit/browser coverage.
- 2026-11-19: Ticket created.
