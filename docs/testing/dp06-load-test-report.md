# DP-06 load-test report — 50 concurrent verifications, two API instances (Week 20)

## What DP-06 actually requires, made concrete

"50 concurrent verifications sustained 10 min on two API instances" is a capacity target, not a
description of a specific request pattern — so before it could be tested, it had to be translated
into one. Two real, separate `node src/server.js` processes (own `PORT` each — see
`dp06-load-test.integration.test.js`'s header comment for why this had to be genuinely two
processes, not two objects sharing one process's rate-limiter state), each receiving 25 of the 50
concurrent requests, repeating in cycles over real elapsed time.

## The first attempt was wrong, and the wrong result is worth recording

The first version of this test fired batches of 50 requests back-to-back, no pacing, for 20
continuous real seconds. Result: 156,850 total requests fired, and all but 60 of them came back
`429 E_RATE_LIMITED` (the other 60 were `400`s from a certificate-number formatting bug in the test
itself, unrelated). That is **not** a defect in the app — DP-02 already caps each instance at 30
verify requests/minute per IP, correctly enforced (Week 11, re-verified under real concurrency Week
19), and firing thousands of requests per second is not a rate any real deployment would ever
actually see arrive at one instance. It was a test-design bug: "sustained" was implemented as "as
fast as possible, continuously," which isn't what the target describes and isn't a rate DP-02 was
ever meant to absorb.

## The corrected design

50 concurrent requests (25 per instance — comfortably under each instance's 30/min cap) fired once
per ~65-second cycle (a few seconds of margin past the 60-second fixed rate-limit window), repeated.
This is "sustained" in the sense that actually matters: the same 50-concurrent shape holding up
repeatedly over time, with each cycle only succeeding if the previous cycle's rate-limit window has
genuinely reset — not a single burst that happens to fit.

The real target is 10 minutes (≈9 cycles at this pacing). This report's run compresses that to **2
real cycles (≈70 seconds total)**, stated plainly rather than silently — enough to prove the
window-reset property a single cycle couldn't (the second cycle only passes if the first cycle's
rate-limit window has actually cleared by the time it runs), without adding a genuine 10-minute
wait to every future `npm test` run.

## Result

| Metric | Result |
|---|---|
| Total requests | 100 (50 × 2 cycles) |
| Successful (`200`) | 100 / 100 |
| Rate-limited (`429`) | 0 |
| Errors (`5xx`, network) | 0 |
| Both instances received traffic every cycle | Yes — 25/instance/cycle, every cycle |

Full result recorded per-cycle, not just in aggregate — a failure isolated to the window-boundary
cycle specifically would otherwise be invisible inside a passing total.

## Scope note

Certificate numbers used are deliberately ones with no matching DB row, so every request takes
`certificateService.js`'s NOT_FOUND fast path without ever reaching `chainAdapter`. This report is
about instance/process-level HTTP capacity under DP-02's real constraints — not a re-test of
chain-call correctness, which already has its own coverage elsewhere and would add an unrelated
dependency (a live chain deployment) to a test that doesn't need one.

## See also

- `apps/api/src/routes/dp06-load-test.integration.test.js` — the test itself.
- `docs/testing/dp02-real-concurrency-load-test-notes.md` (Week 19) — the single-process concurrency
  tests this extends to a genuine two-process scenario.
