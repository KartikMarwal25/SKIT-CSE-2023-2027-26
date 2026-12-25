# A real defect found through Ganache integration testing: `waitForConfirmations()`'s timeout handling

Found this week by actually running `chain.adapter.js`'s Week 18 `waitForConfirmations()` against
a real, freshly-deployed local Ganache instance — not the mocked `chain.adapter.test.js` suite,
which had passed cleanly since Week 18 and gave no hint anything was wrong.

## What was actually done

A disposable script (kept in the verification scratchpad, not committed here) that:

1. Registers a real issuer, submits a real `issueCertificate` transaction against a local Ganache
   instance (`--deterministic`), gets back a real transaction hash.
2. Immediately calls the real `chainAdapter.waitForConfirmations(txHash)` — the exact function a
   future worker/reconciliation sweep would call.

This is closer to what "integration-test the worker... under realistic event volume" (this sprint's
original Amoy task, scoped down in Week 19's note since `apps/worker` doesn't exist) can actually
mean today: exercising the pieces a worker would use, together, for real, against a real chain —
just a local one, at zero cost, instead of a live public testnet.

## What broke

`waitForConfirmations(txHash)` never resolved — not within 20 seconds, not within 60. Diagnostic
polling (`provider.getTransactionReceipt(txHash)` called directly, in a loop) confirmed the
transaction WAS mined immediately, as expected on Ganache. The problem was specifically in
`provider.waitForTransaction(txHash, confirmations, timeout)` itself: called immediately after
submission, it can take its full timeout budget to resolve on an idle Ganache instance — Ganache
only mines a new block when a transaction arrives (no periodic empty blocks), and ethers'
`waitForTransaction` relies partly on new-block events to re-check pending waits; if the specific
block-arrival event for the transaction's own confirming block is missed during listener setup,
there's no *further* block ever coming on an otherwise-idle chain to trigger a re-check, so it sits
until its own timeout fires. (The separate diagnostic script that polled `getTransactionReceipt`
manually before calling `waitForTransaction` did NOT reproduce the stall — by the time it called
`waitForTransaction`, the receipt was almost certainly already available on the very first internal
check ethers itself performs.)

**This is not something `chain.adapter.js` can fix from application code** — it's an interaction
between ethers' polling implementation and Ganache's on-demand-only block production, specific to a
quiet local dev chain. It does not apply to Amoy or any real network, both of which produce blocks
on their own regular schedule regardless of whether this app happens to submit a transaction — a
`waitForTransaction` call there always has a next block coming to trigger a re-check. Week 19's own
live Amoy check (`amoy-worker-integration-note.md`) already exercised the exact same call
successfully, against a real (already-mined) transaction, with no stall.

## The actual, fixable bug this surfaced

While waiting past the full ~120-second `CONFIRMATION_WAIT_TIMEOUT_MS` budget to see how the stall
resolved, the real bug appeared: `provider.waitForTransaction`'s timeout, once it did fire, **threw**
a `TIMEOUT`-coded error — it did not resolve to `null`, contrary to what Week 18's implementation
assumed (and what its mocked test asserted). That meant `waitForConfirmations()`'s
`if (!receipt) { throw new AppError(...) }` branch was dead code: a real timeout let ethers' raw,
unwrapped error propagate straight out of `waitForConfirmations()` — not a clean 503
`E_CHAIN_UNAVAILABLE` the way every other chain-facing failure in this codebase is handled, but an
unhandled rejection.

**Fix:** wrap the `waitForTransaction` call in `try`/`catch`, mapping ANY failure (a real timeout, or
any other provider-level error) to `E_CHAIN_UNAVAILABLE` — the same pattern `verifyCertificate` and
`revokeCertificate` already use elsewhere in this file. The `if (!receipt)` check is kept as a
harmless defensive fallback for a provider implementation that genuinely does resolve `null`, but
the real, observed failure mode is the one the new `catch` block handles.

Verified fixed by re-running the exact same real-Ganache reproduction: `waitForConfirmations()` now
throws a proper `AppError` with `code: 'E_CHAIN_UNAVAILABLE'` once the timeout fires, instead of an
unhandled ethers error.

## Files changed

- `apps/api/src/adapters/chain.adapter.js` — `waitForConfirmations()` wrapped in try/catch.
- `apps/api/src/adapters/chain.adapter.test.js` — the "timeout → E_CHAIN_UNAVAILABLE" test now mocks
  a REJECTION (matching real ethers behavior) instead of a null resolution; the old null-resolution
  case is kept as a separate, explicitly-labeled defensive-fallback test rather than deleted.

## See also

- `docs/architecture/confirmation-depth.md` (Week 18) — the DP-11 values and `waitForConfirmations()`
  this defect was found in.
- `docs/deployment/amoy-worker-integration-note.md` (Week 19) — the live-Amoy check that exercised
  the same call successfully, on a chain that doesn't have this idle-chain quirk.
