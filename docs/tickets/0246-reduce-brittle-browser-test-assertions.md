# Ticket 0246: Reduce Brittle Browser Test Assertions

## Status
- State: `Planned`
- Priority: `Medium`
- Next: `Audit browser specs for incidental copy and layout assertions.`

## Goal
Reduce maintenance noise from browser tests that fail after harmless copy or styling changes, while continuing to detect meaningful regressions in user-visible behavior.

## Requirements
- [ ] Functional browser tests do not depend on exact padding, margins, or other incidental layout values unless those values are an intentional, user-relevant layout contract.
- [ ] Tests check meaningful user-visible outcomes rather than exact full strings of mutable copy, except where exact wording is itself a requirement.
- [ ] Coverage for interactions, navigation, application state, validation outcomes, accessibility, and intentional responsive behavior remains intact.
- [ ] Harmless copy or spacing adjustments do not cause unrelated behavior tests to fail.

## Tasks
- [ ] Audit browser specs for assertions tied to exact copy, spacing, dimensions, or presentation details; distinguish incidental checks from intentional contracts.
- [ ] Refactor incidental assertions to verify the relevant behavior or meaningful UI outcome while retaining checks for intentional layout and copy requirements.
- [ ] Update browser-test guidance with the assertion conventions established by the audit.
- [ ] Run affected browser specs and the browser suite; confirm any remaining exact-copy or layout assertions are intentional.

## Notes
- Follow-up to Ticket 0169: that ticket completed a broad test-suite audit and established behavior-over-incidental-detail guidance; this ticket targets remaining overly strict browser assertions.
- Ticket 0149 addressed stable selectors and semantic markup. This ticket focuses on what browser tests assert after locating an element, not a second selector audit.
- Avoid weakening checks for accessibility, validation, or responsive behavior when those are part of the user-facing contract.

## Relevant Files
- tests/parallel/
- tests/sequential/
- docs/Contributing.md
- .github/skills/testing/SKILL.md

## Progress Log
- 2026-12-15: Ticket created.
