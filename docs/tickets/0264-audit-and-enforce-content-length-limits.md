# Ticket 0264: Audit and Enforce Content Length Limits

## Status
- State: In Progress
- Priority: Medium
- Next: Agree on maximum lengths for post bodies, comments, and publication excerpts before adding validation.

## Goal
Make sure submitted titles, bodies, descriptions, and other authored text respect their intended maximum lengths. Identify where limits are missing and where communities would benefit from changing them.

## Requirements
- [ ] Document the effective limits for authored text, including posts, threads, replies, comments, drafts, links, galleries, media metadata, publication excerpts, profile descriptions, and topic descriptions and rules. Identify missing or conflicting limits across forms, APIs, and storage.
- [ ] Enforce the agreed maximums on the server for every applicable create, edit, reply, and draft submission. Accept otherwise valid text at the limit and reject text one character over with a field-specific error, without truncating it.
- [ ] Where forms show or enforce a limit, use the same counting and normalization rules as the server. Preserve intentional draft differences and keep existing over-limit content readable and unchanged.
- [ ] Record which limits should remain fixed and which, if any, warrant an administrator setting. For each proposed setting, specify its use case, default, safe range, and how lowering it would affect edits to existing content.

## Tasks
- [ ] Trace submission paths from forms through the API to storage. Compare the existing limits and propose defaults for fields that lack one.
  - [x] Audit post titles and bodies, comments and replies, post drafts, and publication excerpts.
  - [x] Compare profile description limits across the account form, API, and storage.
- [ ] Align validation and user-facing guidance with the agreed limits. Update the schema and migration only where storage constraints need to change.
  - [x] Enforce the editor's title range in the Post API while preserving draft title rules.
  - [x] Apply the account form's 256-character description limit in the Profile API, preserving omitted and empty values.
  - [x] Match gallery and image upload editors to their existing 256-character description limits.
  - [x] Validate the recording title minimum after trimming, and keep the existing maximum on the submitted value.
- [ ] Add focused boundary tests for affected paths, including direct API submissions and Unicode or multiline input where counting rules differ. Document the effective limits in the API guide.
- [ ] Record configurability recommendations and open follow-up tickets for approved settings not already tracked.

## Notes
- Ticket 0262 owns the configurable thread-body limit. Use its agreed contract for the thread audit rather than adding a second setting.
- Follow the shared validation convention in Architecture. Use one typed field rule for form checks, editor limits, and server validation. Confirm the existing counting and optionality rules before migrating a field.

## Post and Comment Audit

| Field and path | Form | API | Storage |
| --- | --- | --- | --- |
| Post or reply-post title | The post editor checks 4 to 128 UTF-16 code units on publish. | Both use `/api/post/add`, which applies the same range before publishing. Inline edit does not accept a title. | `post.title` still uses `/.{4,128}/`, which does not explicitly anchor the whole title. |
| Post or reply-post body | The post editor and inline edit have no maximum. | Create has no body-length validation; inline edit checks only that the body is a string. | `post.content` is a string with no length assertion. |
| Comment or nested reply body | Discussion editors, the shared reply composer, and inline edit have no maximum. | Both create paths use `/api/comment/add`, with no body-length validation. Inline edit checks only that the body is a string. | `comment.content` is a string with no length assertion. |
| Publication post excerpt | Optional Markdown with no maximum. | If supplied, it must be a string and have an associated tier. No length limit. | `publicationContent.publicExcerpt` is optional and requires a tier, but has no length assertion. |
| Post draft title, body, and excerpt | The post editor's title check applies to publishing, not saving. | Draft create and update share validation: title is optional with a 128 maximum and no minimum; body and excerpt are optional strings with no maximum. Excerpt requires a tier. | Draft title has a 128 maximum; body and excerpt have no length assertion. |

- The title check leaves existing posts and the schema unchanged. Draft titles are still optional and may be incomplete.
- Agree on body and excerpt maximums before enforcing them. The current Validator counts JavaScript UTF-16 code units; test emoji and multiline input to verify that the form and API count the same submitted text.

## Profile Description Audit

- The account form allowed up to 256 UTF-16 code units, but the API only checked the type. Both now use the same typed rule. Omitted and empty descriptions still work; null is still rejected.
- `user.description` remains an optional string. Existing long descriptions remain readable; a submitted replacement must fit the limit. The profile link and username cooldown are unchanged.

## Gallery and Image Description Audit

- Gallery publication, gallery edits, and gallery draft validation cap descriptions at 256 UTF-16 code units. Gallery publication and edit forms now use the same typed rule as their API routes. Gallery storage also has a 256-length assertion.
- Image upload accepts an optional description of up to 256 UTF-16 code units. The media uploader now applies that limit only for images. Audio upload descriptions and the shared media schema are unchanged.

## Recording Title Audit

- The Recording editor and the publish and edit API routes share the same rule: at least 4 UTF-16 code units after trimming and at most 128 before trimming. The manager still saves trimmed titles, and storage is unchanged.

## Relevant Files
- app/pages/editor/
- app/pages/post/[id].vue
- app/pages/profile/account.vue
- app/components/form/ReplyComposer.vue
- app/components/form/MarkdownEditor.vue
- app/components/system/previews/CommentPreview.vue
- server/api/
- server/utils/repos/DraftManager.ts
- server/utils/repos/RequestValidator.ts
- shared/utils/Validator.ts
- server/assets/schema.surql
- tests/parallel/editing-validation.server.test.ts
- tests/parallel/drafts.server.test.ts
- tests/parallel/posts.server.test.ts
- tests/parallel/account.server.test.ts
- tests/sequential/10-media.server.test.ts
- docs/API.md

## Progress Log
- 2026-12-18: Finished moving shared limits to typed rules in Validator.ts, preserving raw title minima and keeping HTTP errors server-side. CI pending.
- 2026-12-18: Moved optional text checks and draft length limits to direct field rules; incomplete drafts still work. CI pending.
- 2026-12-18: Moved profile, gallery, link, and recording descriptions to typed field rules without changing their limits. CI pending.
- 2026-12-18: Piloted typed field rules for recording titles and image descriptions. CI pending.
- 2026-12-18: Reused shared limits in the gallery, recording, and link forms and their APIs. CI pending.
- 2026-12-18: Consolidated named validation rules and wired the recording editor and API to the shared title rule. CI pending.
- 2026-12-18: Aligned gallery edits and image uploads with their existing description limits. Browser checks pending.
- 2026-12-18: Aligned profile descriptions with the existing form limit and added API boundary coverage. CI pending.
- 2026-12-18: Aligned post and reply-post title validation with the editor and added API boundary tests. CI pending.
- 2026-12-18: Audited post titles and bodies, comment replies, publication excerpts, and post drafts. Identified the missing API title check and open body limits.
- 2026-12-18: Ticket created.
