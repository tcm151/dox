# Ticket 0159: User And Topic Profile Photos

## Status
- State: Planned
- Priority: Medium
- Next: Define photo management permissions and the profile-photo upload flow.

## Goal
Support profile photos for users and topics, replacing the current fixed preview placeholders when a photo is set. Keep a photo or the existing placeholder visible wherever a user or topic profile preview is shown.

## Requirements
- [ ] Users can add, replace, and remove their own profile photo, and authorized topic managers can do the same for topic photos.
- [ ] User and topic previews always show either the saved profile photo or the existing placeholder when no photo is set.
- [ ] Profile photos follow the existing image upload, validation, ownership, and cleanup rules.
- [ ] Focused tests cover permissions, photo updates/removal, and placeholder visibility when photos are absent.

## Tasks
- [ ] Define who may manage user and topic photos and how photo references are stored.
- [ ] Add profile-photo management using the existing image lifecycle and ownership safeguards.
- [ ] Update user and topic preview components to show the saved photo or existing placeholder.
- [ ] Add focused tests for authorization, photo lifecycle, and visible fallbacks.

## Notes
- Assume users manage their own photos and topic moderators manage topic photos; confirm these permissions before implementation.
- Reuse the image ownership and cleanup safeguards from Ticket 0052 where applicable.

## Relevant Files
- app/components/system/previews/UserPreview.vue
- app/components/system/previews/TopicPreview.vue
- app/pages/profile/account.vue
- shared/types/index.ts
- server/assets/schema.surql
- TBD

## Progress Log
- 2026-11-30: Ticket created.
