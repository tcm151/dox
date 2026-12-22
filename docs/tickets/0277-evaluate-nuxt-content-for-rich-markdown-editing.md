# Ticket 0277: Evaluate Nuxt Content for Rich Markdown Editing

## Status
- State: Planned
- Priority: Medium
- Next: Compare Nuxt Content's collection renderer with a standalone runtime component Markdown renderer for a database-backed draft string.

## Goal
Determine whether Nuxt Content's Markdown Components (MDC) syntax can make the Markdown editor more expressive. Try a richer Vue component with structured data without moving posts or drafts out of the database or replacing the existing renderer prematurely.

## Requirements
- [ ] An isolated prototype renders a database-shaped Markdown string in both a live editor preview and a published view. Demonstrate a small component such as a data table with validated structured props, plus ordinary Markdown around it.
- [ ] Evaluate whether the editor can insert and edit that component without losing its Markdown source on save and reopen. Compare authoring effort, preview fidelity, and how the output renders for readers without JavaScript.
- [ ] Treat forum content as untrusted. Only explicitly approved, read-only components can render from author input; their props are validated, and unknown or invalid components have a safe fallback. The prototype must not allow arbitrary Vue execution, bypass content access rules, or broaden the current raw HTML and URL policy.
- [ ] Compare backward compatibility, plain-text and email rendering, server rendering and hydration, preview performance, and dependency maintenance. Recommend adopting a limited component set, keeping the existing renderer, or pursuing a different approach, with evidence from the prototype.

## Tasks
- [ ] Trace how drafts, preview, published views, and plain-text consumers use Markdown today. Confirm which Nuxt Content APIs handle runtime strings versus file-backed collections, and check the support status of the standalone MDC tooling and its successor.
- [ ] Prototype one allowlisted component in an isolated checkout. Check existing Markdown, live edits, save/reopen, unknown component names, invalid props, and how the content falls back where components cannot render.
- [ ] Record the trade-offs and recommendation. If viable, propose a small implementation ticket without changing production rendering or stored content here.

## Notes
- Start with a post draft and a read-only component. Rich blocks in comments, email, feeds, or other authoring surfaces are not part of the pilot.
- [Nuxt Content Markdown and MDC](https://content.nuxt.com/docs/files/markdown) documents collection-backed Markdown. The [Nuxt MDC module page](https://nuxt.com/modules/mdc) documents runtime-string rendering and flags its planned replacement by Comark; verify maintenance and compatibility before choosing a dependency.

## Relevant Files
- app/components/form/MarkdownEditor.vue
- app/components/text/Markdown.vue
- app/utils/markdown.ts
- app/pages/editor/post.vue
- tests/unit/markdown.unit.test.ts
- tests/parallel/editor-post.browser.test.ts
- nuxt.config.ts
- package.json

## Progress Log
- 2026-12-22: Ticket created.
