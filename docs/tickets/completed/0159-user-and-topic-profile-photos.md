# Ticket 0159: User And Topic Profile Photos

## Status
- State: Completed
- Priority: Medium
- Next: None

## Goal
Support profile photos for users and topics. Keep a photo or a locally rendered placeholder visible wherever a user or topic profile preview is shown.

## Requirements
- [x] Users can add, replace, and remove their own profile photo, and authorized topic managers can do the same for topic photos.
- [x] User and topic previews show the saved profile photo, or the local placeholder when no photo is set or the photo cannot be loaded. The placeholder does not rely on an external image service.
- [x] Profile photos follow the existing image upload, validation, ownership, and cleanup rules.
- [x] Each photo upload is reserved for one user or topic and cannot be attached to content. Replacing it deletes the old upload; clearing it only unlinks it.
- [x] Account switching preserves unsaved edits on decline and never sends an in-progress photo save under a different session.
- [x] Focused tests cover permissions, photo updates/removal, and placeholder visibility when photos are absent.

## Tasks
- [x] Define who may manage user and topic photos and how photo references are stored.
- [x] Add profile-photo management using the existing image lifecycle and ownership safeguards.
- [x] Update user and topic preview components to show the saved photo or local placeholder.
- [x] Add focused tests for authorization, photo lifecycle, and visible fallbacks.

## Notes
- Users manage their own photos. Assigned moderators and admins manage topic photos. In both cases, the caller must own the image.
- Photos are public even when user profile details are private, subject to site-wide access rules.
- Reuse the image ownership and cleanup safeguards from Ticket 0052 where applicable.

## Relevant Files
- app/components/system/previews/UserPreview.vue
- app/components/system/previews/TopicPreview.vue
- app/components/system/ProfilePhoto.vue
- app/pages/profile/account.vue
- app/pages/topic/[topic]/tools/profile.vue
- app/utils/session.ts
- shared/types/index.ts
- server/assets/schema.surql
- server/utils/repos/UserManager.ts
- server/utils/repos/TopicManager.ts
- tests/parallel/media.server.test.ts
- tests/parallel/profile-photo.browser.test.ts
- tests/parallel/topics.browser.test.ts

## Progress Log
- 2026-12-22: Pipeline run 71 on `a87b311a` passed the photo permissions and lifecycle tests, the account-switch regressions, and the signed-out browser check. The browser decoded a saved topic image from the CDN, showed the local fallback on a 404 and after clearing, and showed the same fallback on a user profile with no photo.
- 2026-12-22: Consolidated the public browser check to a profile without a photo and a real topic photo that loads, fails to load, and is cleared. The account editor tests still cover preserving unsaved edits and keeping photo changes bound to the starting account.
- 2026-12-22: Changed the topic preview regression to upload, save, load, and clear a real topic photo through the API. Only the user photo fixture and failed loads are mocked. Browser execution is pending.
- 2026-12-22: Replaced the externally hosted placeholder with a same-size icon rendered by the shared component. Updated browser assertions to check the local fallback without mocking a third-party image request.
- 2026-12-22: Made the shared photo component fall back to the existing placeholder when the saved image fails to load, including an error before hydration. Extended the signed-out preview regression for both user and topic photos. Browser execution is pending.
- 2026-12-22: Added a browser regression for saved photos and the fallback in signed-out user and topic previews after clearing. It uses isolated records and exercises the topic clear endpoint. Execution is pending.
- 2026-12-22: Pipeline run 64 on `96848ac3` passed the photo lifecycle and account editor regressions. The browser tests verify the account editor placeholder, not the public user and topic preview fallbacks after clearing a photo.
- 2026-12-21: Pipeline run 56 passed on `ad471ca8` with the enabled user/topic photo lifecycle and ownership cases, plus the photo-specific account-switch cases. The account editor's placeholder was covered; that does not verify the wider user/topic preview fallbacks.
- 2026-12-18: Reserved photo uploads for one profile. Replacing deletes and refunds the old upload; clearing still only unlinks. CI pending.
- 2026-12-18: Guarded account switches during saves and bound photo requests to their starting session. Added browser coverage; CI pending.
- 2026-12-18: Added public photos with separate user and topic updates, plus regression tests; CI validation pending.
- 2026-11-30: Ticket created.
