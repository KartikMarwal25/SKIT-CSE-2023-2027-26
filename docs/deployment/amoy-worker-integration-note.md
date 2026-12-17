# Amoy worker integration testing — Week 19 scope note

**The task as planned:** "Integration-test the worker against the live Amoy testnet under
realistic event volume." **What's actually possible this week, stated plainly:** `apps/worker`
still does not exist in this build — `worker-event-listener-spec.md` (Week 16) and
`reconciliation-sweep-spec.md` (Week 17) are both design specs, not code, and confirmation-depth
handling (Week 18) lives on `chain.adapter.js`, not on a worker process. There is no running worker
to integration-test against anything, live Amoy or otherwise. Silently narrowing scope without
saying so would misrepresent what got built this week; inventing a worker just to have something to
test against would misrepresent the codebase's actual state even more. So this week does the
closest genuine, honest thing instead: verifies — read-only, zero-cost — that the specific
low-level pieces a future worker would depend on (a live RPC connection to the real deployed Amoy
contract, and `waitForConfirmations()`, built last week) actually work against the real network, not
just against mocks.

## What "under realistic event volume" would require, and why it isn't done here

Testing a worker under realistic event volume against a *live* public testnet means generating that
volume — real `anchorCertificate`/`revokeCertificate` transactions, submitted and paid for in real
(testnet) MATIC gas from the real custodian wallet whose private key is in `.env`. The standing
project constraint is that these credentials are for read-only, zero-cost verification only, and
must never be used to submit real transactions or otherwise deplete real gas. A genuine load test is
therefore explicitly out of scope for this build, not just this week — it would need either (a) a
second, disposable testnet deployment funded separately for load-testing purposes (a real
infrastructure decision, not something to improvise inside a single week), or (b) the worker to
exist at all, tested against a local Ganache instance generating however much "volume" the test
wants for free, which is the more realistic path once `apps/worker` is actually built.

## What WAS verified, read-only, against the real live network

Run from a disposable script, never committed to this repo (it exists only in the verification
scratchpad) — using the real `RPC_URL` already present in `.env`, per the project's standing
"real credentials, read-only/zero-cost use only" allowance:

| Check | Result |
|---|---|
| `provider.getNetwork()` — is the RPC endpoint actually live and on Amoy? | `chainId: 80002` ✓ |
| `provider.getBlockNumber()` — is it actually advancing, not a stale cached response? | A real, current block number ✓ |
| `contract.queryFilter(CertificateAnchored)` — can a real event log actually be found and read from the deployed contract? | Found 1 real `CertificateAnchored` log, with a real transaction hash |
| `provider.waitForTransaction(realTxHash, 1, 30000)` — the exact call `chain.adapter.js`'s `waitForConfirmations()` (Week 18) makes internally, against a REAL already-mined transaction | Resolved correctly, reporting the transaction's real block number and confirmation count (44,093+ confirmations, since the transaction is not recent) |
| `contract.totalAnchored()` | `14` — matches the count already recorded during Week 14's read-only Amoy deployment verification |

No transaction was submitted at any point. `waitForTransaction` against an already-mined hash is a
pure read (the node already has the receipt; it returns immediately) — this is meaningfully
different from waiting on a transaction this session submitted, which is why it's safe to do without
touching gas at all.

## What this does and doesn't prove

It proves `chain.adapter.js`'s Week 18 `waitForConfirmations()` logic is not just correct against a
mock (already covered by `chain.adapter.test.js`) but genuinely compatible with how a real Polygon
Amoy JSON-RPC node actually responds — the receipt shape, the confirmation counting, the timeout
parameter all behave as `chain.adapter.js` assumes. It does **not** prove anything about worker
behavior under load, event ordering under concurrent submissions, or reconciliation-sweep behavior
under a real backlog — none of which can be tested honestly until `apps/worker` exists to test.

## See also

- `docs/deployment/amoy-deployment-verification.md` (Week 14) — the original read-only verification
  this note extends (same contract, same `totalAnchored()` count, confirming nothing has drifted).
- `apps/api/src/adapters/chain.adapter.js` — `waitForConfirmations()` (Week 18), the function this
  note's live check exercises.
- `docs/architecture/worker-event-listener-spec.md` (Week 16), `docs/architecture/
  reconciliation-sweep-spec.md` (Week 17) — the not-yet-built worker this task was originally
  scoped against.
