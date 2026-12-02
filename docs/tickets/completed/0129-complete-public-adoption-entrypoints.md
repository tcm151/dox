# Ticket 0129: Complete Public Adoption Entrypoints

## Status
- State: `Completed`
- Priority: Medium
- Next: None

## Goal
Connect the repository and public demonstration to a clear self-hosting journey. Describe what operators can actually install and use without confusing the project with its host site's identity or unfinished features.

## Requirements
- [x] The README prominently separates the Production Quickstart and supported download from contributor setup and provides clear Demo, Install, and Get Help links. Demo opens `https://forum.tcmdev.ca/about`; Get Help opens the repository's Operator Help, not the demo's Contact page.
- [x] An anonymous demo visitor can discover a concise ClassicForum introduction, representative public discussion examples, installation requirements, and support destinations using existing pages/topics/pins.
- [x] A checked screenshot set or short walkthrough demonstrates only available workflows using approved accounts/content and excludes private moderation/account data.
- [x] Public feature descriptions distinguish implemented source, the supported release, and enabled/verified demo behavior; audio, wiki, store, and other unfinished workflows are not presented as supported.
- [x] Project naming and repository links are consistent while preserving configurable instance branding; redirects alone are not treated as broken links or a reason to rename the application.
- [x] The complete introduction-to-content-to-download-to-install-to-help path is checked anonymously, with working destinations and no contributor build requirement.

## Tasks
- [x] Confirm the public demo host with the owner.
- [x] Identify the canonical project/repository destination and the supported release's actual feature scope.
- [x] Update the README's operator/contributor entrypoints and unsupported feature claims.
- [x] Review the existing About copy, ClassicForum topic, and public posts, threads, and galleries. Reuse suitable examples and get approval for any missing content or production changes.
- [x] Verify that the About page, representative post and thread details, the published release listing, Production Quickstart, and Operator Help are accessible while signed out.
- [x] Verify the complete About-to-content-to-download-to-install-to-help path after the example links and updated support guidance are published. Capture only public pages if screenshots are needed.
- [x] Add the README Demo link after the signed-out walkthrough and verify the README entrypoints again.
- [x] Coordinate hosting and support links with Tickets 0131 and 0132.

## Notes
- The 2026-11-17 adoption review identified a contributor-only README Quick Start, an audio-support claim, and a demo introduction that was not immediately discoverable.
- The owner approved `forum.tcmdev.ca` as the public ClassicForum demo. Keep the site's existing identity and content; use `/about` to explain the project and direct visitors to installation and help. Demo approval does not make the site's Contact page a project support channel.
- The current README points to the GitHub Releases listing, Quickstart, and Support, separately from Contributing. Quickstart identifies the Linux x64 archive and checksum. The same three links opened from the demo's About page. Add the README demo link only after the anonymous path is checked.
- The owner updated production About to follow the README without an Explore Demo section. A signed-out read-only check on 2026-11-30 confirmed the README sections and GitHub link destinations render. The page has no public example links, and the Galleries feed has no public results.
- The owner confirmed a gallery example is not required for the demo. On production `v2026.6.6`, signed-out `/about` matched the README sections and destinations, and the brand opened `/feed/home` with public discussion content. A visible "Failed to authenticate request" notice followed a 401; no content detail was opened. The owner confirmed the authentication fallback fix is already in `dev`; production verification remains pending until that candidate is released and deployed.
- The About page and README now use the release link label `latest Linux x64 release`; the README's duplicate wording was corrected locally. The README Demo link remains pending until the signed-out production path passes.
- Use the existing configured About summary, topics, and pins where appropriate; verify affected routes against the findings in Ticket 0128 before relying on them.
- Completed Ticket 0117 reconciles the roadmap. This ticket owns the visitor-facing description and adoption path, not removal of unfinished work from the roadmap.
- A pilot can have a narrower supported feature set than the full roadmap. Do not promise importers, managed hosting, unlimited media, or a particular community capacity.

## Relevant Files
- README.md
- CHANGELOG.md
- app/pages/about.vue
- app/pages/contact.vue
- docs/Quickstart.md
- docs/Contributing.md
- docs/Support.md
- app/utils/httpError.ts
- app/utils/hints.ts
- app/utils/data.ts
- app/utils/freshness.ts
- app/utils/session.ts
- server/utils/auth.ts
- tests/parallel/galleries.server.test.ts
- tests/parallel/http-errors.server.test.ts
- tests/parallel/navigation.browser.test.ts
- tests/utils/browser-fixtures.ts

## Progress Log
- 2026-12-01: The owner confirmed the pinned thread's wiki reference is a prospective use case, not a claim of implemented support. All requirements and tasks are complete; moved the ticket to Completed.
- 2026-12-01: Added only the README Demo link to the approved `/about` destination; preserved all existing feature wording and the Support label. Rechecked the anonymous About → Home → pinned thread → release → Production Quickstart → Operator Help path and confirmed those destinations load without a release. The production navigation still records a 401 for the background inbox notifications request, but no user-visible error appears and feed content loads; the owner considers the small issue resolved. Confirmed the Quickstart/hosting documentation and published Operator Help links align with Tickets 0131 and 0132; Ticket 0131's separate hosting measurement remains blocked. The pinned thread's wiki reference remains the only open feature-scope question.
- 2026-12-01: Rechecked signed out on production `v2026.6.7`: About → Home `/feed/home` → pinned thread `/thread/tnxeohr67eg5hb3ewz4y` → release `v2026.6.7` → Production Quickstart → Operator Help all loaded. Quickstart showed Linux/systemd, Node 24, and release-artifact requirements; Operator Help showed setup and support destinations. The About-to-Home client navigation still sent a 401 to `/api/profile/notifications?dismissed=false&pageSize=1`; direct feed load did not, and no notice appeared. Added an auth eligibility guard to automatic inbox refreshes; the new browser regression reproduced the request before the fix and passed afterward. `yarn.cmd test --file navigation.browser.test.ts` passed (10/10; 18/18 including setup), and `yarn.cmd typecheck` passed. The fix is local and not deployed. Opening the pinned thread increased its visit count from 18 to 19. Keep the README Demo link pending until production is rechecked after deployment.
- 2026-12-01: Signed-out production is now on `v2026.6.7`. About loaded and its brand opened `/feed/home`, which showed public posts and a pinned ClassicForum post; the browser recorded a 401 while loading the feed, with no error notice in the page snapshot. The latest GitHub release page showed the Linux x64 archive and checksum, but the Production Quickstart returned 503, so the end-to-end path is not yet verified. The README's release version was updated locally. Its existing audio/video wording that support development is ongoing is intentional and remains unchanged. Keep the README Demo link withheld until the full path passes.
- 2026-11-30: The owner clarified that a public gallery example is not required for the demo. Production `v2026.6.6` showed public content on signed-out `/feed/home`, but a visible authentication error followed a 401. The owner confirmed this is fixed in `dev`; a read-only snapshot of the shared local `dev` feed showed no 401 or authentication notice. Corrected the duplicate release-link label in README to match production About. Keep the README Demo link pending until the candidate is released/deployed and the production path is rechecked.
- 2026-11-30: The owner updated production About to follow the README without an Explore Demo section. A signed-out read-only check confirmed its introduction, sections, and GitHub link destinations render. The displayed release link label is `latest Linux x64 release`, while the README repeats `latest` and `release`; otherwise the visible copy matches. The public Galleries feed remains empty, and this check did not re-verify the full anonymous path.
- 2026-11-30: Signed-out walkthrough confirmed the About page, linked SurrealDB post and release-update thread, latest public release `v2026.6.6` with its Linux x64 archive and checksum, Production Quickstart, and Operator Help all load. The public gallery feed is empty. The About copy still has `operatred`, `Discoverablity`, and `taking a lookg`; the example release thread describes a wiki, which is not a supported workflow. The `dev` package version is `2026.6.7`, while `v2026.6.6` remains the latest published release. No public copy changes were made.
- 2026-11-29: Retried the public GitHub Quickstart on the repository's current `dev` branch; the Quickstart and Operator Help pages loaded anonymously. The earlier 503 did not reproduce. This confirms document availability only; archive installation and the complete About-to-content-to-help walkthrough remain open, so the README Demo link stays withheld.
- 2026-11-29: The signed-out About page's release link opened GitHub `v2026.6.6` and showed the Linux archive and checksum. The Production Quickstart returned GitHub HTTP 503, so the remaining Quickstart/Help path was not retried or marked verified; the README Demo link remains withheld until the full path succeeds.
- 2026-11-29: Separated README install guidance from contributor setup and corrected the README typos. The Demo link remains unchanged until the anonymous end-to-end walkthrough is verified.
- 2026-11-29: Expired active sessions now clear the matching token and saved profile after a session-authentication 401, reset the tab's authenticated state, and avoid clearing a newer session or unrelated 401s. Navigation regressions for both datasource and API requests passed (`yarn.cmd test --file navigation.browser.test.ts`, 15/15), and `yarn.cmd typecheck` passed. The full suite remains blocked by the unrelated pagination assertion in `tests/sequential/12-search.server.test.ts`. This remains local and undeployed; the anonymous adoption path and README Demo link remain open.
- 2026-11-29: The owner updated the demo About summary with the approved post and discussion examples; gallery content remains omitted. Fixed the confusing rejected-token hint locally by allowing optional authentication to fall back to anonymous on 401 and showing a sign-in warning for remaining 401s. Focused gallery and HTTP-error tests passed (18/18 and 11/11), and `yarn.cmd typecheck` passed. The fix is not deployed; the full anonymous adoption path and README Demo link remain open.
- 2026-11-27: Verified `/about`, an existing post's direct URL, and the ClassicForum topic and its thread in the signed-out shared tab. The thread and its reply rendered; in-app navigation showed an authentication error even though a direct load did not show it. The public release listed the Linux x64 archive and checksum, and the Quickstart and published Operator Help opened without signing in to GitHub. No archive was downloaded or installed in this pass.
- 2026-11-27: The owner approved `forum.tcmdev.ca` as the public demo. Kept the demo work in this ticket and planned to use `/about` as its entry point. Production and the README demo link were left unchanged pending content review and anonymous verification.
- 2026-11-27: Opened an existing post from the Posts feed and reloaded its `/post/...` URL. The post rendered at the same address instead of redirecting to `/feed`. This was a signed-in check on the example deployment, not approval to use it as the public demo.
- 2026-11-27: Direct navigation to `/about` stayed on that route, and an existing public thread opened from the ClassicForum topic. Both checks used the signed-in example deployment on `v2026.6.6`. The anonymous path and direct `/post/...` entry were not checked.
- 2026-11-27: Followed the example deployment's About links to Releases, Production Quickstart, and Operator Help in the shared browser. All three loaded, and GitHub showed `v2026.6.6` as Latest. This was not a signed-out walkthrough of an approved demo.
- 2026-11-27: Removed the publication prerequisite after Ticket 0127 closed with the supported Linux x64 archive available. The approved demo and anonymous end-to-end check remain open.
- 2026-11-27: Reconciled the rewritten README with the adoption checklist. Source links are present for release downloads, installation, and help; the approved demo, examples, and anonymous end-to-end check remain open.
- 2026-11-18: In-app About and a public post opened from the feed, but direct GETs to `/about` and an existing `/post/...` URL returned HTTP 302 to `/feed` from Nginx. The introduction-to-content path remains unverified pending proxy inspection; checks were signed in.
- 2026-11-18: README separates production install from source setup, uses canonical config names, avoids claiming unfinished audio support, and links Operator Help. The supported v2026.6.3 Linux x64 archive and checksum are now linked; demo verification and approved public support destinations remain open.
- 2026-11-17: Recorded demo reliability as a completion prerequisite alongside the actual download; content drafting and unrelated support/hosting work remain parallel.
- 2026-11-17: Ticket created. No README, demo content, branding, or deployment changes were made.
