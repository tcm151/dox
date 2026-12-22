# Ticket 0264: Audit and Enforce Content Length Limits

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Make sure submitted titles, bodies, descriptions, and other authored text respect their intended maximum lengths. Identify where limits are missing and where communities would benefit from changing them.

## Requirements
- [x] Document the effective limits for authored text, including posts, threads, replies, comments, drafts, links, galleries, media metadata, publication excerpts, profile descriptions, and topic descriptions and rules. Identify missing or conflicting limits across forms, APIs, and storage.
- [x] Enforce the agreed maximums on the server for every applicable create, edit, reply, and draft submission. Accept otherwise valid text at the limit and reject text one character over with a field-specific error, without truncating it.
- [x] Where forms show or enforce a limit, use the same counting and normalization rules as the server. Preserve intentional draft differences and keep existing over-limit content readable and unchanged.
- [x] Record which limits should remain fixed and which warrant an administrator setting. Track the setting's use case, default, safe range, and policy for editing existing text in its implementation ticket.

## Tasks
- [x] Trace submission paths from forms through the API to storage. Compare the existing limits and record which fields are intentionally left uncapped.
  - [x] Audit post titles and bodies, comments and replies, post drafts, and publication excerpts.
  - [x] Compare profile description limits across the account form, API, and storage.
  - [x] Compare thread body limits across publishing, replies, inline editing, and drafts.
  - [x] Compare link title, URL, and description limits across forms, APIs, drafts, and storage.
  - [x] Check how recording metadata, staged audio, and topic profile text are validated and stored.
- [x] Align validation and user-facing guidance with the agreed limits. Update the schema and migration only where storage constraints need to change.
  - [x] Enforce the editor's title range in the Post API while preserving draft title rules.
  - [x] Apply the account form's 256-character description limit in the Profile API, preserving omitted and empty values.
  - [x] Match gallery and image upload editors to their existing 256-character description limits.
  - [x] Validate the recording title minimum after trimming, and keep the existing maximum on the submitted value.
  - [x] Apply the existing thread body rule to both reply forms and inline edits without truncating the user's text.
  - [x] Apply the existing link rules before publishing and saving a description edit.
  - [x] Apply the existing gallery title and description rules before publishing and saving a description edit.
  - [x] Apply the approved topic description and rules maximums to the editor and API.
  - [x] Check existing draft text maxima before saving from the editor, without applying publish rules.
- [x] Add focused boundary tests for affected paths, including direct API submissions and Unicode or multiline input where counting rules differ. Document the effective limits in the API guide.
- [x] Record configurability recommendations and open follow-up tickets for approved settings not already tracked.

## Notes
- Ticket 0262 owns the only proposed setting: a thread-body limit of 256 to 2,048 UTF-16 code units, defaulting to 512, so communities can choose shorter threads or allow more context. Lowering it must not rewrite existing content. The policy for editing existing over-limit threads remains open in that ticket.
- Keep approved title, description, URL, and topic rules limits fixed. Post bodies, comments, and publication excerpts remain uncapped; draft bodies keep their existing save rules. No other settings were approved.
- Follow the shared validation convention in Architecture. Use one typed field rule for form checks, editor limits, and server validation. Confirm the existing counting and optionality rules before migrating a field.

## Post and Comment Audit

| Field and path | Form | API | Storage |
| --- | --- | --- | --- |
| Post or reply-post title | Requires at least 4 UTF-16 code units after trimming and at most 128 as submitted. | `/api/post/add` uses the same rule and saves the original title. Inline edit does not accept a title. | The `/.{4,128}/` assertion is unanchored. |
| Post or reply-post body | The post editor and inline edit have no maximum. | Create has no body-length validation; inline edit checks only that the body is a string. | `post.content` is a string with no length assertion. |
| Comment or nested reply body | Discussion editors, the shared reply composer, and inline edit have no maximum. | Both create paths use `/api/comment/add`, with no body-length validation. Inline edit checks only that the body is a string. | `comment.content` is a string with no length assertion. |
| Publication post excerpt | Optional Markdown with no maximum. | If supplied, it must be a string and have an associated tier. No length limit. | `publicationContent.publicExcerpt` is optional and requires a tier, but has no length assertion. |
| Post draft title, body, and excerpt | The post editor's title check applies to publishing, not saving. | Draft create and update share validation: title is optional with a 128 maximum and no minimum; body and excerpt are optional strings with no maximum. Excerpt requires a tier. | Draft title has a 128 maximum; body and excerpt have no length assertion. |

- The title check leaves existing posts and the schema unchanged. Draft titles are still optional and may be incomplete.
- Post bodies, comments, and publication excerpts remain uncapped, including on draft saves where applicable.

## Profile Description Audit

- The account form allowed up to 256 UTF-16 code units, but the API only checked the type. Both now use the same typed rule. Omitted and empty descriptions still work; null is still rejected.
- `user.description` remains an optional string. Existing long descriptions remain readable; a submitted replacement must fit the limit. The optional profile link has no maximum in the form, API, or storage. The username cooldown is unchanged.

## Gallery and Image Description Audit

- Gallery publication, gallery edits, and gallery draft validation cap descriptions at 256 UTF-16 code units. Publish and edit both require a description string but allow it to be empty. The publishing form also uses the API title rule: at least 4 UTF-16 code units after trimming and at most 128 as submitted. Draft titles remain optional with no minimum. Gallery storage asserts lengths for both titles and descriptions.
- Image upload accepts an optional description of up to 256 UTF-16 code units. The uploader and API count each line break once, including CRLF produced by multipart encoding, and do not rewrite the description. Audio upload descriptions and the shared media schema are unchanged.

## Recording and Staged Audio Audit

- The Recording editor and the publish and edit API routes share the same rule: at least 4 UTF-16 code units after trimming and at most 128 before trimming. The manager still saves trimmed titles, and storage is unchanged.
- Recording forms and publish and edit APIs use a 256-code-unit maximum for the description and allow an empty string. Recording storage asserts lengths for both titles and descriptions. Draft titles and descriptions are optional with the same maxima, but incomplete titles can be saved.
- The shared uploader shows a description field for audio, but `uploadAudio` does not persist that multipart field. Authored descriptions belong to the recording rather than the staged asset.

## Thread Body Audit

- Thread creation, quoting, replies, and inline edits use the same API rule: at least 4 UTF-16 code units after trimming and at most 512 as submitted. The editors and reply forms check it before sending requests. Thread storage uses an unanchored `/.{4,512}/` assertion, not an equivalent length check.
- Draft saves accept incomplete or over-limit thread text. Do not truncate drafts or change their save rules when applying publishing limits.

## Link Text Audit

- Link publishing checks a title minimum of 4 UTF-16 code units after trimming, plus submitted maxima of 128 for the title, 2048 for the URL, and 256 for the description. Inline description edits use the same description rule. Publishing still accepts omitted or empty descriptions; edit accepts an empty string but not omission.
- Link draft create and update allow optional, incomplete values with the same maxima. Storage asserts all three lengths on links and only the title maximum on drafts. Preview metadata is stored separately and does not change these rules.

## Topic Profile Audit

- Topic profile saves require both fields to be strings and accept empty strings. The editor and API cap the description at 512 UTF-16 code units and the rules at 8,192. Storage still allows either field to be absent and has no length assertions for them. There is no migration or rewrite; older over-limit text stays readable but must be shortened to save the profile.

## Relevant Files
- app/pages/editor/
- app/pages/post/[id].vue
- app/pages/link/[id].vue
- app/pages/thread/[id].vue
- app/pages/thread/components/ThreadReply.vue
- app/pages/profile/account.vue
- app/pages/topic/[topic]/tools/profile.vue
- app/components/form/ReplyComposer.vue
- app/components/form/MarkdownEditor.vue
- app/components/system/previews/CommentPreview.vue
- server/api/
- server/utils/repos/DraftManager.ts
- server/utils/repos/RequestValidator.ts
- shared/utils/Validator.ts
- server/assets/schema.surql
- tests/parallel/editing-validation.server.test.ts
- tests/parallel/editing.browser.test.ts
- tests/parallel/editor-post.browser.test.ts
- tests/parallel/drafts.server.test.ts
- tests/parallel/posts.server.test.ts
- tests/parallel/account.server.test.ts
- tests/parallel/topics.server.test.ts
- tests/sequential/10-media.server.test.ts
- docs/API.md

## Progress Log
- 2026-12-22: Pipeline run 71 on `a87b311a` passed the full suite, including topic and profile API boundaries, draft and inline edit validation, and image uploads. The approved limits are documented in the API guide; Ticket 0262 retains the configurable thread limit and its unresolved edit policy.
- 2026-12-22: Pipeline run 70 passed the installer, typechecks, and build but failed browser checks. Updated the uploader to validate the current file description and hid decorative icons from the accessible names of the edit controls. The browser rerun is pending.
- 2026-12-22: Kept one browser Unicode description boundary on links and a representative save on galleries. The uploader test checks that over-limit text stays local; the shared rule test owns multipart line-break counting.
- 2026-12-22: Applied the existing draft title, URL, and description rules in the shared editor save path. Extended the Post editor regression to check that keyboard saves retain a 129-code-unit title without sending it and that a 128-code-unit title saves unchanged. Browser execution is pending.
- 2026-12-22: Pipeline run 68 passed the app and shared typecheck on `fdf2ba89`. An unrelated publication preview type error stopped the full Nuxt typecheck before the build and regressions ran.
- 2026-12-22: Applied the approved 512-code-unit topic description and 8,192-code-unit topic rules caps in the editor and API, with boundary and persistence coverage. Left post bodies, comments, excerpts, and their draft rules unchanged. Tests were not run.
- 2026-12-22: Finished the field audit and reused the post title rule for publish feedback. Extended the draft-publish browser case to check that an incomplete title stays local. New maximums still need a decision; tests were not run.
- 2026-12-22: Added image description validation before upload and made the shared rule count multipart line breaks like the textarea. Added boundary coverage for emoji and line breaks and for retaining rejected text without uploading. Tests were not run.
- 2026-12-22: Added client validation for gallery publishing and inline description edits. Extended the link description regression to cover the same 256-code-unit boundary for galleries. Browser execution remains pending.
- 2026-12-22: Reused the published link rules in the editor and inline description edit. Added browser coverage for preserving an over-limit emoji and multiline edit locally and saving exactly 256 UTF-16 code units. Browser execution remains pending.
- 2026-12-22: Added the same client-side rule to inline thread edits and covered an over-limit multiline edit that must stay open without sending a save request. Browser execution remains pending.
- 2026-12-22: Reused the existing thread body rule in direct and nested reply forms. Added browser coverage for an over-limit emoji reply and a reply that is too short after trimming. Browser execution remains pending.
- 2026-12-21: Pipeline run 56 passed the enabled post-title and profile-description API boundary cases on `ad471ca8`. The recording-title editor test was disabled in that run. Body, comment, and excerpt limits still need a decision.
- 2026-12-18: Shared title and description rules between forms and APIs. Title minima now ignore edge whitespace; submitted maxima and incomplete draft support are unchanged. Added boundary tests for post titles and profile descriptions. CI and browser checks pending.
- 2026-12-18: Audited posts, comments, excerpts, and drafts. Body and excerpt limits still need a decision.
- 2026-12-18: Ticket created.
