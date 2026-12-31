# Sprint 4 security-test cycle — close-out

Closes the cycle `sprint4-security-findings-consolidated.md` (Week 20) opened. Two parts: an
independent retest of every real defect fixed across the sprint, and a final status pass over each
SEC-* finding.

## Retest of fixed defects

Every real defect found and fixed anywhere in Sprint 4, re-run independently this week — a fresh
local Ganache instance, fresh Postgres throwaway schemas, the full test suite, not just trusting the
week each fix landed in that it stayed fixed.

| Defect | Found | Fixed | Retest this week |
|---|---|---|---|
| `certificates.routes.test.js` mock-ordering bug (a stray static import defeated `jest.unstable_mockModule`) | Week 12 | Week 12 | Pass — `certificates.routes.test.js` green |
| `verify.integration.test.js` migrations-path off-by-one | Week 14 | Week 14 | Pass — `verify.integration.test.js` green (real Ganache) |
| `tx.repo.test.js` asserting `block_number` as a number instead of the real BIGINT-as-string | Week 17 | Week 17 | Pass — `tx.repo.test.js` green (real Postgres) |
| `chain.adapter.js`'s `waitForConfirmations()` assumed ethers resolves `null` on timeout; it actually rejects — a real timeout leaked an unwrapped error instead of `E_CHAIN_UNAVAILABLE` | Week 20 | Week 20 | Pass — `chain.adapter.test.js`'s corrected mock (a real rejection, not a null resolution) still green |
| `dp06-load-test.integration.test.js`'s first version fired unpaced traffic and got flooded with `429`s from DP-02 correctly enforcing itself | Week 20 | Week 20 | Pass — re-ran the full 2-cycle paced version fresh this week: 100/100 clean, both real instances, real elapsed time |

Full independent re-run this week: **`apps/api` — 17/17 test suites, 94/95 tests (1 still-skipped
placeholder, unrelated to any of the above), zero failures. `contracts` — 27/27 passing, 3 pending
(pre-existing, honest TODOs unrelated to security).**

## SEC-* findings — final Sprint 4 status

| ID | Week 20 status | Sprint 4 close status | Notes |
|---|---|---|---|
| SEC-01 — `POST /certificates` has no auth check | Open | **Open — carried to Sprint 5** | Confirmed still true this week (`sprint4-api-surface-freeze.md`, Week 21, restates it directly in that route's own section) |
| SEC-02 — issuance attributed to a hardcoded institution | Open | **Open — carried to Sprint 5** | Same fix as SEC-01, tracked together |
| SEC-03 — TAMPERED unreachable | Open (feature-dependent) | **Open — carried to Sprint 5+** | No document-upload flow yet; unchanged |
| SEC-04 — per-process rate limiting under multi-instance deployment | Open (design decision needed) | **Open — needs a product decision** | This week's independent DP-06 retest re-confirms the underlying behavior (each instance's limit is genuinely independent); no code change without a decision on Redis vs. accepting the current scale |
| SEC-05 — no real institution sign-in/session boundary | Open (feature-dependent) | **Open — carried to Sprint 5** | `sprint4-frontend-freeze.md` (Week 21) restates it against the current route table |
| SEC-06 — any issuer can revoke any certificate | Closed — intentional | **Closed — no change** | Re-confirmed against the unchanged contract source this week |

**Nothing closed this sprint that wasn't already closed at Week 20** — SEC-01 through SEC-05 all
remain genuinely open, honestly carried into Sprint 5 rather than marked resolved because the sprint
is ending. Closing the test *cycle* means every finding has a current, re-verified status and an
owner-facing next step, not that every finding has a fix.

## What Sprint 5 (Security Hardening) inherits

1. SEC-01/SEC-02 together, since they're one real fix.
2. A product decision on SEC-04 before any code change.
3. SEC-03 and SEC-05 both depend on features (document upload, real sign-in) not yet scheduled.

## See also

- `docs/testing/sprint4-security-findings-consolidated.md` (Week 20) — the findings this closes out.
- `docs/api/sprint4-api-surface-freeze.md`, `docs/frontend/sprint4-frontend-freeze.md`,
  `docs/deployment/sprint4-blockchain-freeze.md` (Week 21) — the other three freeze documents this
  cross-references for current status.
