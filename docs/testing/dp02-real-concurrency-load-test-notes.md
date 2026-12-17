# DP-02 real-concurrency load-test notes (Week 19)

## What's different from Week 11's `dp02-dp03-load-test-notes.md`

Week 11's rate-limit tests (`rate-limiter.mw.test.js`) call `createRateLimiter`'s returned function
directly, in a tight synchronous `for` loop, with fake timers standing in for elapsed time. That
proves the limiter's *counting logic* is correct — exact thresholds, window resets, per-key
isolation — but a synchronous loop can never expose a concurrency bug, because each call finishes
before the next one starts by construction. It also never touches the real Express app or the real
routes DP-02's limits are actually mounted on.

This week's `rate-limit.load.test.js` closes both gaps:

| Gap in Week 11's tests | What this week adds |
|---|---|
| Requests fired one at a time, synchronously | `Promise.all` — many real HTTP requests in flight concurrently, interleaved by the event loop across real async work (JSON body parsing, the route handler's own `await` points) |
| The limiter function tested directly, never the mounted route | Real `supertest` requests against the actual `createCertificatesRouter`/`createAuthRouter` output, with the real DP-02 values (30/min, 10/min) |
| Fake timers for the window-reset case | A real `setTimeout`-based wait past a real (shortened, for test speed) window, with concurrent bursts fired on both sides of the boundary |

## Why concurrency even needed checking, given Node is single-threaded

`createRateLimiter`'s bucket check-and-increment (`rate-limiter.mw.js`) is synchronous — no `await`
between reading `existing.count` and writing `existing.count += 1`. In a single-threaded event loop,
that means the whole check-and-increment for one request always completes before the next request's
synchronous portion starts running, even if many requests are "concurrent" from the client's point of
view. So there was good reason to expect no race — but "good reason to expect" isn't the same as
"verified," and a naive read-check-write pattern is exactly the shape of code that WOULD have a race
in a multi-threaded runtime or if an `await` were ever accidentally introduced into the hot path
later. Firing 45 real concurrent requests against a 30/min limiter and getting back exactly 30
successes and 15 rejections — never 29-and-16, never 31-and-14 — is the actual evidence for that,
not an assumption.

## Result

All three new tests pass consistently across repeated runs (no flakes observed). Full `apps/api`
suite result recorded in this week's README.

## See also

- `docs/testing/dp02-dp03-load-test-notes.md` (Week 11) — the counting-logic tests this extends.
