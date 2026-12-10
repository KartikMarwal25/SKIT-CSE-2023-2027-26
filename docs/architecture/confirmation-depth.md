# Confirmation depth (DP-11)

Answers the open item both `worker-event-listener-spec.md` (Week 16, "Confirmation depth's actual
value for each network... a deployment-config decision, not an architectural one") and
`reconciliation-sweep-spec.md` (Week 17, same open item, restated for the sweep's `ANCHORING`/
`REVOKING` check) deliberately left unfilled. Implemented in `chain.adapter.js`'s
`waitForConfirmations()` this week.

## The values

| Network | Confirmations required | Why |
|---|---|---|
| `ganache` | 1 | Single-validator, instant-mining local dev chain — there is no meaningful reorg risk to wait out. Waiting for more than 1 confirmation here would only slow down local development for no safety benefit. |
| `amoy` | 5 | A public testnet. Real block production, real (if low-value) reorg risk, but not economically contested the way a mainnet is — 5 blocks is a conventional, moderate safety margin for a testnet, not a rigorously derived number. |
| `mainnet` | 30 | Not currently deployed anywhere in this project (no `contracts/deployments/mainnet.json` exists) — included now so the map is complete and the eventual real-money deployment doesn't ship with a testnet-level confirmation depth by oversight. 30 is a conservative, commonly-used margin for finality on a heavily-used public chain, chosen because under-confirming a real-money transaction is a far worse failure than a certificate simply taking longer to show as `ACTIVE`. |

An unrecognized network name falls back to 1 confirmation (`chain.adapter.js`'s
`DEFAULT_CONFIRMATIONS_REQUIRED`) rather than throwing — the same "fail toward availability, not
paranoia" choice already made elsewhere in this codebase (e.g. an unset `PINATA_GATEWAY` just
shortens the gateway list instead of erroring).

## Where this is used, and where it isn't yet

`waitForConfirmations(txHash)` is a new, standalone export on the chain adapter — `issueCertificate`
and `revokeCertificate` still return as soon as the transaction is *submitted*, unchanged from
before. Nothing in this build calls `waitForConfirmations()` yet: it exists for the future worker
(`worker-event-listener-spec.md`) and reconciliation sweep (`reconciliation-sweep-spec.md`) to call
once either is actually implemented — `apps/worker` still doesn't exist in this build, same status
both of those specs already state. This week closes the specific "what number goes here" gap those
specs left open; it does not implement the worker itself.

## Why a wait-based check, not a fixed delay

`waitForConfirmations()` calls ethers' `provider.waitForTransaction(txHash, confirmations, timeout)`
rather than sleeping a fixed amount of time and then checking once. A fixed delay would either be
too short on a congested network (spuriously reporting "not confirmed yet" when it likely would
confirm moments later) or wastefully long on a fast one (Ganache mining every transaction instantly
makes any fixed delay pure overhead). Waiting on the actual block count as it happens is correct
under both extremes without needing per-network tuning beyond the confirmation count itself.

## See also

- `apps/api/src/adapters/chain.adapter.js` — `waitForConfirmations()`, `CONFIRMATIONS_REQUIRED`.
- `docs/architecture/worker-event-listener-spec.md` (Week 16) — the primary caller this exists for.
- `docs/architecture/reconciliation-sweep-spec.md` (Week 17) — the secondary caller (its
  `ANCHORING`/`REVOKING` "check the chain before assuming failure" step).
