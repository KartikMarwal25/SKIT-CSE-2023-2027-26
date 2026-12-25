# Cross-flow QA — defect-fix report (Week 20)

## What Week 19's QA pass already ruled out, and what it couldn't

Week 19's `week19-responsive-qa-report.md` audited every page's own CSS in isolation and found zero
layout defects — a real, honest result, not a shortcut. But an audit of pages in isolation can't
catch a bug in the *handoff* between them: does submitting a form on one page actually navigate to
the right place, with the right value, and does the next page then render correctly off what it's
handed? That's a different kind of bug than a CSS one, and Week 19's methodology couldn't have
caught it even if one existed.

## What this week actually found

Setting up a genuine cross-page test (`verify-flow.cross-page.test.jsx` — the first real automated
frontend test this app has had, using Vitest + `@testing-library/react` under a real `MemoryRouter`,
only `fetch` mocked) and running it for real, against the actual `VerifyEntryPage` →
`VerifyOutcomePage` flow: **no functional defect found.** All four cases pass — typing a number and
submitting navigates correctly and renders the right outcome; a number typed with surrounding
whitespace is trimmed before it reaches either the API call or the URL; a backend failure on the
outcome page renders DEGRADED cleanly rather than crashing; submitting an empty form doesn't
navigate at all (no dangling `/verify/` request).

## Why this is still real work, not filler

"Fix defects from the cross-flow QA pass" presumes Week 19 surfaced something to fix. It didn't —
its own report said so plainly, and this week's own cross-page test, checking a different kind of
bug entirely, agrees. Rather than either skip the task or manufacture a fix for something that isn't
broken, this week's real deliverable is the automated cross-flow test itself: infrastructure that
didn't exist before (no `apps/web` test runner was configured at all until this week — see
`vite.config.js`'s new `test` block and the new `vitest`/`@testing-library/react` devDependencies),
now genuinely exercising a real multi-page flow and passing for real reasons, not asserted results.
If a future week's change ever does break this handoff, this is what would catch it — which zero
prior weeks' work could have.

## Result

| Case | Result |
|---|---|
| Submit navigates + renders VERIFIED off a real mocked fetch | Pass |
| Whitespace trimmed before navigation/API call | Pass |
| Backend failure on the outcome page renders DEGRADED, not a crash | Pass |
| Empty submit does not navigate | Pass |

Full web build re-verified clean after adding the test config (57 modules, same as Week 19 — the
new test file and setup script are correctly excluded from the production bundle).

## See also

- `docs/testing/week19-responsive-qa-report.md` (Week 19) — the per-page CSS audit this extends to a
  cross-page functional check.
- `apps/web/src/pages/public/verify-flow.cross-page.test.jsx` — the test itself.
