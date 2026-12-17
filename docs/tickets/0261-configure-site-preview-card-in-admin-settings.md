# Ticket 0261: Configure the Site Preview Card in Admin Settings

## Status
- State: Planned
- Priority: Medium
- Next: Define how Admin Settings saves the image choice and displays an active deployment override.

## Dependencies
- [0254](0254-clarify-classicforum-branding-and-site-previews.md): Verify the bundled image and site-level metadata before extending their configuration.

## Goal
Let administrators manage the image shown when Home or About is shared without editing deployment files.

## Requirements
- [ ] Admin Settings shows the effective preview image and lets administrators upload a replacement, restore the bundled default, or use a text-only preview.
- [ ] The choice persists across restarts. An explicit deployment override still takes precedence, and Admin Settings explains when it is active.
- [ ] Uploaded preview images are validated and served at a stable public HTTPS URL without exposing other media. Only administrators can change or remove the image.
- [ ] Home and About use the effective image in their initial Open Graph and Twitter Card metadata. Published content retains its own preview, and private-site access rules are unchanged.

## Tasks
- [ ] Define how the image choice is stored and how the bundled default, uploaded image, text-only choice, and deployment override are resolved.
- [ ] Implement the Admin Settings controls and authorized image upload and removal. Reuse existing image validation and storage where practical.
- [ ] Verify save, replace, reset, override, and denied access. Update operator documentation for the new controls.

## Notes
- This ticket covers the site share image. The homepage route and content are separate work in Ticket 0258.

## Relevant Files
- app/pages/admin/settings.vue
- app/app.vue
- app/utils/siteMetadata.ts
- public/images/site-share-card.png
- docs/Support.md
- tests/parallel/admin-settings.browser.test.ts
- tests/parallel/content-metadata.browser.test.ts

## Progress Log
- 2026-12-17: Ticket created.
