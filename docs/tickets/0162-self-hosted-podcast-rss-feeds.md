# Ticket 0162: Self-Hosted Podcast RSS Feeds

## Status
- State: Planned
- Priority: Medium
- Next: Define show ownership, feed scope, and episode metadata for the preferred `feed` prototype.

## Goal
Let a community publish podcast episodes hosted by the ClassicForum instance and distribute them through podcast-compatible RSS feeds.

## Requirements
- [ ] Define whether a podcast show and feed are instance-, user-, or topic-scoped, and who can manage show metadata.
- [ ] Published audio episodes can be assigned to a show and include the metadata required by podcast clients.
- [ ] Each show exposes a valid RSS feed with stable episode identifiers and enclosure URLs served by the self-hosted instance.
- [ ] Private, staged, deleted, or otherwise unavailable audio is excluded from public feed output.
- [ ] Episode removal and media lifecycle changes keep feed items and enclosure URLs consistent.

## Tasks
- [ ] Define show ownership, required channel metadata, episode metadata, and feed update behavior.
- [x] Research feed-generation libraries and custom XML-generation trade-offs.
- [ ] Prototype `feed` with the required show and episode metadata; use `feedsmith` only if this reveals a coverage or API gap.
- [ ] Extend the audio publication model to associate published episodes with shows.
- [ ] Generate a public podcast RSS feed with safe XML encoding, stable enclosures, and appropriate response headers.
- [ ] Ensure episode files remain on the configured ClassicForum media storage and support reliable podcast-client downloads.
- [ ] Add focused coverage for feed validity, episode visibility, media URLs, and deletion or availability changes.
- [ ] Document storage, bandwidth, backup, and retention considerations for operators hosting podcast media.

## Notes
- Ticket 0043 completed the generic audio detail, playback, feed integration, and media lifecycle; this ticket adds podcast show metadata and syndication.
- The publication foundation uses shared media assets and Recording records. Podcast show and RSS implementation has not started and is now unblocked.
- Self-hosting means the ClassicForum instance stores and serves episode files; the feature must not require an external media host.
- This ticket is for podcast feeds, not generic RSS feeds for all forum posts.
- The initial comparison favors `feed` for this feature, with `feedsmith` as a fallback if required podcast fields are awkward or incomplete. No package has been installed yet.

## Library Research

Reviewed upstream project documentation and npm metadata on 2026-12-04.

### Options

- **Preferred: [`feed`](https://github.com/jpmonette/feed).** Its current 6.0.0 release generates RSS 2.0, Atom, and JSON Feed, is TypeScript-based and tested, and exposes podcast mode plus audio/enclosure fields for URL, MIME type, byte length, and duration. It also offers generic extensions for additional podcast tags. Confirm that the required Apple/iTunes fields are expressible cleanly through its current API. The package lists `xml-js` as a runtime dependency.
- **Fallback: [`feedsmith`](https://feedsmith.dev/reference/feeds/rss).** Its current 3.1.0 release generates RSS and has typed generation support for iTunes and Podcast Index namespaces, including show- and episode-level fields. It is an actively developed, broader parser/generator with `fast-xml-parser` and `entities` runtime dependencies; prefer it if the `feed` prototype cannot express or test required fields cleanly.
- **[`podcast`](https://github.com/maxnowack/node-podcast)** has a purpose-built API for common iTunes show and episode fields and enclosures. Its current 2.0.1 release dates to 2022 and depends on [`rss`](https://github.com/dylang/node-rss), whose current 1.2.2 release dates to 2017, so maintenance and compatibility should be checked before adoption.
- **[`xmlbuilder2`](https://github.com/oozcitak/xmlbuilder2)** is a lower-level XML document builder/serializer, not a podcast feed model. It is a reasonable fallback if the project owns RSS and podcast field mapping but wants structured XML construction rather than string concatenation.
- A small custom serializer is technically feasible because this feature only emits RSS 2.0. However, the project would own XML escaping and valid characters, namespace declarations, correct date formatting, enclosure attributes, stable GUID behavior, and every future podcast extension. Avoid interpolating titles or descriptions directly into XML; if hand-building proves necessary, use an XML builder and cover those invariants with focused tests.

### Direction and validation constraints

- Prototype the preferred `feed` package with the planned show and episode metadata, checking required Apple/iTunes fields and generated XML. Keep domain rules such as public-episode filtering and stable IDs in ClassicForum; switch to `feedsmith` only if the prototype finds a concrete coverage or API gap.
- Apple Podcasts requires a public RSS 2.0 feed, a unique stable GUID per episode, and an enclosure with URL, byte length, and media type. Its hosting requirements also call for HTTP HEAD and byte-range support. These are end-to-end feed/media requirements, not guarantees made by an XML generator. The existing audio route and media tests already cover byte ranges; verify HEAD behavior as part of this ticket. See [Apple's podcast RSS requirements](https://podcasters.apple.com/support/823-podcast-requirements).
- Keep custom serializer work as a fallback, not the default. Do not select a parser-only library: ClassicForum needs to generate feeds, not consume arbitrary feeds.

## Relevant Files
- app/pages/editor/recording.vue
- shared/types/index.ts
- shared/types/requests.ts
- server/api/audio/upload.ts
- server/api/recording/publish.ts
- server/routes/cdn/audio/[fileName]/index.ts
- server/assets/schema.surql
- server/assets/migrations/2026.7.0.surql
- tests/sequential/11-media.server.test.ts
- package.json
- yarn.lock
- docs/Architecture.md
- docs/Roadmap.md

## Progress Log
- 2026-12-04: Compared feed-generation libraries with custom XML generation; recorded `feed` as preferred and `feedsmith` as fallback pending a metadata-focused prototype. No dependency added.
- 2026-12-03: Ticket 0043 completed, unblocking podcast show and RSS work.
- 2026-12-03: Updated prerequisite context after the media and Recording publication foundation was completed under Ticket 0042; podcast show/RSS work remains planned behind Ticket 0043.
- 2026-12-03: Moved from Deferred backlog to Planned.
- 2026-11-30: Ticket created.
