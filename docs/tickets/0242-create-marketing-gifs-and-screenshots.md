# Ticket 0242: Create Marketing GIFs and Screenshots

## Status
- State: `In Progress`
- Priority: `High`
- Next: `Set up the Workbench example on a disposable instance and check the four screenshot views.`

## Goal
Show people what ClassicForum looks like before they install it. Add screenshots to the README and make short GIFs to share on social media.

## Requirements
- [ ] The asset set demonstrates representative, currently supported user and operator workflows using a verified release or clearly identified demo.
- [ ] Four captioned screenshots show a feed, a thread with replies, the editor, and a moderation view using synthetic data. Add them to the README and make them easy to find from the Quickstart and the example site's About page.
- [ ] GIFs and screenshots are legible at social-media viewing sizes, and the GIFs are concise, loop cleanly, and do not rely on audio.
- [ ] Captures use approved public or purpose-created demo content and exclude private messages, personal account data, credentials, moderation details, and other sensitive information.
- [ ] Captions and any accompanying copy accurately describe the demonstrated features and self-hosted operating model without implying unsupported or unverified capabilities.
- [ ] Final exports and reusable source captures are stored in a documented, repository-appropriate location with filenames and formats suitable for reuse.

## Tasks
- [x] Choose target platforms and asset dimensions; select representative examples for the four screenshot views and the short GIFs.
- [ ] Verify each selected workflow and prepare safe, representative content and accounts for recording.
- [ ] Capture, edit, and export a cohesive set of screenshots and short looping GIFs.
- [ ] Review every asset for readability, factual accuracy, privacy, and consistency; document the asset location and provide concise sharing copy.
- [ ] Add the screenshots with meaningful alt text to the README and verify that the Quickstart and About page point visitors to working examples.

## Notes
- Related to Ticket 0129 and Ticket 0128: build on their verified adoption path and demo findings without repeating the walkthrough or creating a separate marketing application.
- Ticket 0253 tracks the public interactive demo. Capture from an isolated local instance if the public demo is not ready.
- A feed crop can be considered for the site preview in Ticket 0254 after the screenshot passes review.
- Keep claims aligned with the supported release and the workflows actually shown; do not promote roadmap plans as existing features.

## Capture Brief

### Fixture

Use the **Discussion Threads** setup profile on a disposable installation. Do not send real email or process real payments. Record the exact release or demo version. Create a `Workbench` topic. Use `demo-maker` and `demo-builder` as members and give `demo-moderator` the moderator role for Workbench. Do not show the setup administrator in the captures.

- Seed three Workbench discussions: "How do you organize small parts?", "A fold-down bench for a small workspace", and "What is on your bench this weekend?"
- Add two replies and one nested follow-up to the small-parts discussion. Use ordinary details like labeled trays, drawer depth, and a removable divider.
- From `demo-builder`, report a separate Workbench thread posted by `demo-maker` with the reason "Duplicate of the small-parts discussion." Leave it pending so the moderator view shows a report on another member's content. Use no real abuse, complaints, or moderation history.

### Screenshot Set

Capture at 1440 × 900 in the same theme and zoom. Store the reviewed PNGs in `docs/images/showcase/` and use the proposed captions in the README. Add descriptive alt text based on the final images.

| File | View and framing | Proposed caption |
| --- | --- | --- |
| `threads-feed.png` | `/feed/threads`: Workbench threads with the topic labels and sorting controls visible. | Browse active discussions and switch between Hot, New, and Top. |
| `thread-replies.png` | `/thread/:id`: the small-parts discussion with a visibly nested reply. | Follow a discussion and reply directly to another member. |
| `thread-editor.png` | `/editor/thread`: a member's draft asking how to label parts trays, with Workbench selected. | Write a thread and choose its topic before publishing. |
| `moderation-queue.png` | `/moderator/reports`: the assigned moderator's pending duplicate report and topic controls. | Review reports for the topics you moderate. |

### Short Loops

For Reddit sharing, export silent GIFs at 960 × 540 and aim for 6–10 seconds each. Crop around the action and check that text is readable at the final size. Record a member opening the reply box and submitting a short reply, and a moderator expanding then collapsing the synthetic complaint. Reset between takes rather than accumulating duplicate replies or reports.

Before export, check that browser chrome, other tabs, system notifications, account emails, credentials, and unrelated content are absent. Review the final files before adding any README, Quickstart, About, or social links.

## Relevant Files
- README.md
- app/pages/about.vue
- app/pages/editor/thread.vue
- app/pages/feed/threads.vue
- app/pages/moderator/reports.vue
- app/pages/thread/[id].vue
- docs/Quickstart.md
- docs/Support.md
- server/api/moderator/reports.ts

## Progress Log
- 2026-12-17: Picked demo content, roles, routes, captions, and export sizes. Checked the routes in source. The demo content is not seeded and the images have not been captured.
- 2026-12-17: Raised priority to High and scoped the screenshot set and its placement in the onboarding material based on visitor feedback.
- 2026-12-14: Ticket created.
