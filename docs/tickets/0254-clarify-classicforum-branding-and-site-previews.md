# Ticket 0254: Clarify ClassicForum Branding and Site Previews

## Status
- State: In Progress
- Priority: High
- Next: Deploy the bundled image to the example site and verify the Home and About previews.

## Goal
Name ClassicForum as the software behind the example site without replacing the site's name. Make Home and About recognizable when shared.

## Requirements
- [x] The shared site footer visibly says that the site runs ClassicForum, including on About, and the About browser title includes ClassicForum while retaining the configured instance name.
- [x] The public GitHub repository description names ClassicForum and describes it as a self-hosted forum. Public links point to the confirmed project repository; a repository rename is out of scope.
- [ ] The initial server-rendered HTML for the public home destination and About page includes an appropriate title, description, and publicly accessible absolute preview-image URL in Open Graph and Twitter Card metadata.
- [ ] Site-level defaults respect configurable branding on other installations and do not override existing content-specific metadata or expose restricted images.

## Tasks
- [x] Audit the About source, browser title defaults, site metadata, and the public GitHub repository description and destination.
- [x] Add attribution to the shared footer and give About a browser title that preserves the instance name.
- [x] Add configurable site preview metadata for Home and About.
- [x] Bundle the approved preview image as the HTTPS default, with a custom URL override and a text-only option.
- [ ] Deploy the bundled image to the example site.
- [ ] Verify the example site's initial HTML and share previews; confirm that a representative content detail still emits its own metadata.

## Notes
- Ticket 0238 completed metadata for published content detail pages. Ticket 0129 established the public adoption links while preserving instance branding.
- Ticket 0242 may supply a public preview image. Ticket 0253 owns the link to the separate interactive demo.
- Ticket 0261 covers configuring the site preview image in Admin Settings.
- The public `tcm151/dox` repository description already calls ClassicForum a self-hosted forum. No GitHub edit or rename is needed.

## Relevant Files
- README.md
- app/app.vue
- app/components/navigation/SiteFooter.vue
- app/pages/about.vue
- app/utils/contentMetadata.ts
- app/utils/siteMetadata.ts
- public/images/site-share-card.png
- docs/images/showcase/site-share-card.html
- docs/.env.example
- docs/Support.md
- nuxt.config.ts
- scripts/release.env
- scripts/test-runner/server.mjs
- tests/parallel/content-metadata.browser.test.ts
- tests/parallel/navigation.browser.test.ts

## Progress Log
- 2026-12-18: CI passed the Home and About metadata, bundled image, and content detail checks. Deployment and live preview verification are still pending.
- 2026-12-17: Updated the initial-HTML regression to exercise the bundled image on Home and About with no image override. The custom URL and text-only behavior remain covered by unit tests. Test execution is pending.
- 2026-12-17: Exported the welcome-thread card at 1200 × 630 and bundled it as the HTTPS default. Deployment and verification of generated previews remain open.
- 2026-12-17: The user reported the full suite and typecheck passing, including the attribution, About title, and initial-HTML metadata regressions. Selecting an image and verifying the public preview remain open.
- 2026-12-17: Added Home and About link previews to the initial HTML and documented the optional description and image settings. Confirmed that the public repository description already names ClassicForum. Added tests for the rendered previews. The preview image and test run are still pending.
- 2026-12-17: Added ClassicForum attribution to the shared footer and updated the About tab title. Added tests for the server-rendered title, the configured site name, and the footer on About and Contact.
- 2026-12-17: Ticket created.
