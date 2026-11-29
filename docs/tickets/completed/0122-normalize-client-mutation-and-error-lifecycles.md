# Ticket 0122: Normalize Client Mutation And Error Lifecycles

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Apply the established try/catch/finally mutation lifecycle consistently to older interactive workflows. Make HTTP error interpretation reusable and type-safe while retaining existing hints, warnings, and request correlation.

## Requirements
- [x] Every touched mutation resets pending state on success, rejection, and unexpected failure.
- [x] Failed submissions retain user input and remain retryable without emitting success or closing the form.
- [x] Repeated activation while pending cannot issue duplicate requests from the affected controls or alternate submission paths.
- [x] Shared error interpretation accepts unknown and consistently obtains the status and safe message without repeated any casts and property-chain variations.
- [x] Existing request IDs and original error objects reach the hint system where available.
- [x] Expected 409/429 warning behavior and deliberate optional-feature fallback policies remain explicit rather than becoming generic errors.
- [x] Browser coverage checks feedback failure/retry, successful clearing, pending controls, and representative warning and request-correlation cases.

## Tasks
- [x] Repair the feedback submission lifecycle using the existing ButtonSpinner and hint conventions.
- [x] Inventory similar legacy mutations and migrate only confirmed lifecycle or error-interpretation inconsistencies.
- [x] Reuse or add a small HTTP-error reader at the existing request/hint boundary without creating a universal mutation framework.
- [x] Replace duplicated status/message extraction in the affected workflows and preserve diagnostic context.
- [x] Add controlled failure and retry coverage.

## Notes
- The feedback submit failure/reset path is already fixed. Keep it as a reference, not as pending work.
- The newer appeal submission flow resets state in finally, and ButtonSpinner disables its button while loading.
- Status extraction differs between post, gallery, thread, and topic-profile callers. The moved account form adds another variant: it assumes `error.response` exists before checking for the expected username-cooldown `409`.
- Ticket 0115 covers datasource read presentation, Ticket 0113 covers identity ownership, and Ticket 0114 covers draft cancellation.
- Keep feedback and report reasons plain text where they are rendered as plain text; this is not a Markdown conversion or visual redesign.

## Relevant Files
- app/components/system/Feedback.client.vue
- app/components/form/ButtonSpinner.vue
- app/pages/appeal/[id].vue
- app/plugins/errorHandler.ts
- app/utils/data.ts
- app/utils/hints.ts
- app/utils/httpError.ts
- app/utils/moderation.ts
- app/components/system/previews/CommentPreview.vue
- app/pages/developer/query.vue
- app/pages/link/[id].vue
- app/pages/post/[id].vue
- app/pages/thread/[id].vue
- app/pages/thread/components/ThreadReply.vue
- app/pages/gallery/[id].vue
- app/pages/profile/account.vue
- app/pages/topic/[topic]/tools/moderators.vue
- app/pages/topic/[topic]/tools/profile.vue
- tests/parallel/
- tests/parallel/error-handling.browser.test.ts
- tests/parallel/http-errors.server.test.ts

## Progress Log
- 2026-11-29: Added an app/utils error reader and `useHints().addHttpError()` to normalize unknown errors, preserve request IDs, and route explicit warning-status arrays to warnings. Updated affected request, mutation, and datasource callers while keeping topic 403 redirects and input retry behavior. Added error-shape and 409/429 browser regressions. Typecheck and focused server/browser tests passed.
- 2026-11-27: Updated the remaining error-handling work for the account route move and new cooldown warning. Feedback completion evidence is unchanged.
- 2026-11-18: Fixed the feedback submission lifecycle with an in-flight guard, error hint carrying the original request error, and a `finally` reset. Added browser coverage for empty-input warning, pending disablement, duplicate activation, retained text and request ID on a mocked failure, and successful retry/clearing. `feedback.browser.test.ts` passed 1/1 test and 9/9 including setup; editor diagnostics are clean. Other mutation lifecycles and shared error normalization remain open.
- 2026-11-17: Ticket created from the developer consistency review. Failure and retry behavior were not runtime-verified.
