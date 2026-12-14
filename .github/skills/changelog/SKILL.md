---
name: changelog
description: "Use when creating or reviewing ClassicForum release entries in CHANGELOG.md. Covers version matching, completed-ticket coverage, plain-language style, migration notices, and validation."
argument-hint: "Optional release version"
---

# Release Changelog

Use this skill for release-entry content and review. Use the [release skill](../release/SKILL.md) for CI, tagging, publication, and recovery.

## Timing And Scope

- Prepare a release entry only after the implementation and its required checks are complete. During development, `package.json` may already contain the target version and its matching migration; keep `CHANGELOG.md` at the latest published release and do not add a placeholder or `Unreleased` section.
- Start from the latest released tag. Review commits and tracked changes since it, relevant completed tickets, and intended untracked files. Preserve unrelated work and keep unfinished work out of the release entry.
- Represent the intent of every completed ticket since the last release. Group related work into clear entries where practical, but do not include ticket numbers or links.
- Include only verified outcomes. A prepared changelog entry does not mean that a commit has passed CI or that a release has been published.
- Use `year.major.patch`; `package.json` is the application-version source. Add the dated changelog section for that version only when preparing the verified release candidate.
- Use exactly one dated heading in the existing form `## [<version>] - YYYY-MM-DD`, matching `package.json`. The release workflow extracts that unique section.

## Writing Style

- Write for non-technical readers. Follow the concise, outcome-focused style of the existing changelog: use plain language, active verbs, and short bullets.
- Describe what people can now do, what changed for them, or what problem was fixed. Translate internal work into its practical benefit; group related implementation work rather than listing classes, APIs, schemas, or refactors.
- Do not put ticket numbers or links in the changelog. State each completed ticket's intent in ordinary release-note language.
- Use only the existing `Added`, `Changed`, `Fixed`, and `Security` categories that apply. Do not add a separate `Release` or metadata section.
- Clearly disclose important effects on existing installations, especially data or balance changes caused by migrations. Verify the effect against the migration and its approved scope; do not hide it in vague wording.
- State user-relevant limitations, such as test-mode-only payments, when omitting them could create a false expectation. Keep detailed operator instructions and support policy in their owning documentation.
- Do not claim external provider delivery, production behavior, or other outcomes that local tests cannot prove.

## Validation

- Check that every completed ticket since the previous release is represented, while planned or in-progress work and unverified claims are absent.
- Confirm the version and date match the package, and that there is exactly one non-empty dated section for that version.
- Run `node scripts/extract-release-notes.mjs <version>` to verify the release workflow can extract the entry.
- Review the focused changelog diff and run `git diff --check`.
