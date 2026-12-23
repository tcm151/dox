# Ticket 0281: Allow Topics to Be Disabled

## Status
- State: Planned
- Priority: Medium
- Next: Confirm how existing topic links, follows, and alerts should behave while topics are disabled.

## Goal
Let administrators turn off topics for the site without deleting existing topics or changing which content can be published without them.

## Requirements
- [ ] Admin Settings has a site-wide toggle for topics. Topics stay enabled by default on new and upgraded installations.
- [ ] While topics are disabled, the app hides topic discovery and topic selection controls. Users can still publish without topics, and the server rejects attempts to create or newly assign topics.
- [ ] Disabling topics preserves topic records, existing content assignments, follows, and alerts. Re-enabling topics restores access without rebuilding those records or changing the saved Topics feed preference.

## Tasks
- [ ] Define how the disabled state affects direct topic links, topic reads, existing topic labels, moderation, follows, and alert delivery.
- [ ] Add the setting to the schema, migration, shared types, validation, defaults, and Admin Settings.
- [ ] Apply the setting to topic routes, publishing controls, and server-side topic creation and assignment. Verify that editing existing content does not remove its topic assignments.
- [ ] Add focused coverage for disabling, publishing without topics, rejecting new assignments, and restoring access after re-enabling.

## Notes
- `feeds.topics` controls the dedicated Topics feed, not the site-wide feature. The new setting should take precedence without overwriting it.
- Ticket 0143 documents the narrower scope of the existing feed setting.

## Relevant Files
- app/pages/admin/settings.vue
- app/pages/feed.vue
- app/pages/topic/
- app/pages/editor/
- app/utils/settings.ts
- server/api/topic/
- server/assets/schema.surql
- server/utils/migrations.ts
- server/utils/repos/SettingsManager.ts
- server/utils/repos/TopicManager.ts
- shared/types/index.ts

## Progress Log
- 2026-12-23: Ticket created.
