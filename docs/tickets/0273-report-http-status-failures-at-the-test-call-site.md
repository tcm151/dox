# Ticket 0273: Report HTTP Status Failures at the Test Call Site

## Status
- State: In Progress
- Priority: Medium
- Next: Force a status mismatch in the passing link deletion test and verify the diagnostic points to the spec line before updating other tests.

## Goal
Report a failed HTTP status check at the assertion in the test. Show which request failed without making developers trace through a shared helper.

## Requirements
- [ ] An unexpected status reports the file and line of the failing assertion in the spec, not just the location of `expectStatus` in the test tooling.
- [ ] The failure shows the expected and actual status and enough request or test-stage context to distinguish multiple calls. Any response detail included is useful and does not expose credentials or session tokens.
- [ ] Tests retain their exact status assertions and existing behavior checks.

## Tasks
- [ ] Reproduce a representative mismatch and capture the reported location and diagnostics. Compare inline Vitest assertions with a matcher only if it preserves the spec location.
- [ ] Adopt the simplest approach that keeps failures at the call site. Update the server specs and shared fixtures that call `expectStatus`, and remove the old helper and TODO if they are no longer needed.
- [ ] Verify a deliberate mismatch in a test with multiple HTTP requests, then restore the expected status and verify the affected suite passes. Document the assertion pattern for contributors.

## Notes
- `expectStatus` currently calls Vitest's `expect` inside `test-server.ts`. It accepts an optional stage message and may use a parsed response body for failure detail.
- Ticket 0246 covers brittle assertion text. This ticket concerns where a failure points and what it reports, not weakening assertions.

## Relevant Files
- tests/utils/test-server.ts
- tests/utils/vitest-fixtures.ts
- tests/parallel/posts.server.test.ts
- .github/skills/testing/SKILL.md

## Progress Log
- 2026-12-23: Pipeline 73 and Pipeline 75 passed the parallel server suite, including the inline `200` checks in the link deletion test. This verifies the passing path only; the deliberate mismatch and the remaining `expectStatus` callers are still open.
- 2026-12-22: Tried inline assertions in the link deletion test. Both still require `200` and use different labels without printing the response body. The failure output and passing test still need to be checked.
- 2026-12-22: Ticket created.
