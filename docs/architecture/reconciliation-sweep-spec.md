# Reconciliation sweep spec

Design only — `apps/worker` doesn't exist in this build yet, same status as
`worker-event-listener-spec.md` (Week 16). This spec is the sweep ADR-010 authorizes, made concrete
enough to implement without further design decisions.

## States swept, and the stall threshold

The sweep queries for certificates in one of the four transient states whose `updated_at` is older
than `stallThresholdSec` (a single configured value — a per-state threshold isn't worth the
complexity difference, since all four states represent "an external call is in flight and hasn't
come back"):

- `PENDING_STORAGE` — waiting on the IPFS pin.
- `PENDING_ANCHOR` — pinned, waiting to submit the anchor transaction.
- `ANCHORING` — anchor transaction submitted, waiting for confirmation.
- `REVOKING` — revoke transaction submitted, waiting for confirmation.

`stallThresholdSec` needs to be comfortably longer than the slowest expected external call under
normal conditions (an IPFS pin or a chain confirmation can legitimately take tens of seconds) —
set too short, the sweep starts retrying calls that were simply still in flight, which wastes calls
and, for the two on-chain states, wastes gas on a resubmission that wasn't actually necessary.

## Per-state handling

**`PENDING_STORAGE` stalled → fail immediately.** There is no in-flight external reference to check
on — the document was never successfully pinned, so there is nothing to retry the *result* of. The
sweep transitions the certificate straight to `FAILED` with a `failure_cause` explaining the storage
step stalled without completing.

**`PENDING_ANCHOR` stalled → retry the chain submission.** The file is already pinned (an
`ipfs_cid` exists), so the sweep re-fetches it and calls `chainAdapter.issueCertificate` again,
recording the new transaction the same way a fresh submission would. This is the one case where a
stall genuinely just means "we never got as far as submitting."

**`ANCHORING` / `REVOKING` stalled → check the chain before assuming failure, don't blindly
resubmit.** Unlike `PENDING_ANCHOR`, a transaction *was* already submitted here — it may have
actually confirmed, with only the worker's own bookkeeping failing to record that (a crash between
the chain call returning and the DB write, or an RPC failure specifically on the confirmation
receipt rather than the submission). Blindly resubmitting `issueCertificate`/`revokeCertificate` in
this state risks a second on-chain transaction for something that already succeeded — wasted gas at
best, a confusing `AlreadyRevoked`/`CertificateAlreadyExists` revert at worst. So the sweep first
calls the read-only `chainAdapter.verifyCertificate` (or the future equivalent status check) for the
certificate's hash:

- If the chain already reflects the expected end state (anchored for `ANCHORING`, revoked for
  `REVOKING`), the sweep transitions the certificate straight to `ACTIVE`/`REVOKED` — no new
  transaction, just catching up the DB to what the chain already says. This is the same
  confirmation-driven transition the event listener would have made; the sweep is just the one that
  noticed instead.
- If the chain does not yet reflect it, the sweep resubmits the transaction (same shape as the
  `PENDING_ANCHOR` case), on the theory that the original submission was genuinely lost rather than
  merely unconfirmed.

## Attempt limits — a stuck certificate must eventually stop being retried

Each retry (as opposed to a "catch up to what the chain already shows" transition, which isn't a
retry and doesn't count against the limit) increments a `reconcile_attempts` counter on the
certificate. After `MAX_RECONCILE_ATTEMPTS` retries with no successful confirmation, the sweep gives
up and transitions the certificate to `FAILED` with a `failure_cause` recording that reconciliation
was exhausted, rather than retrying indefinitely. A certificate that fails this many chain
submissions in a row is very unlikely to succeed on attempt six for reasons a human isn't already
better positioned to investigate (a genuinely broken RPC endpoint, an underfunded custodian wallet,
a contract-level issue) — the sweep's job is to recover from transient failures automatically, not
to mask a persistent one behind an ever-growing retry count.

## Avoiding wasted races with the event listener

Both the event listener and the sweep can call `lifecycleService.transition()` for the same
certificate. `lifecycleService`'s compare-and-set (rule D5, `certificate.repo.js`'s `updateStatus`)
already guarantees the DB write itself can't double-apply — whichever one gets there first wins, and
the second one's compare-and-set simply misses and returns nothing. But letting the sweep routinely
race a chain submission or resubmission against an event the listener is about to process anyway
would waste real calls (and, for a resubmission, potentially real gas) on races that were never
going to matter. The sweep's query is scoped by the stall threshold specifically so this is rare in
practice — anything caught by the event listener within a reasonable time never gets old enough for
the sweep to pick it up in the first place. The remaining rare-but-possible race (the listener is
mid-processing an event for a certificate exactly as the sweep's query runs) is accepted as a cost
worth paying for a simple design, rather than solved with additional coordination — see ADR-010's
"Consequences" for why this is treated as acceptable rather than engineered away.

## What this spec deliberately leaves open

- The exact SQL query shape for "transient state older than threshold" and whether it needs its own
  index — a real decision, left for whoever implements this against the certificate table's actual
  query patterns at that point.
- Whether `reconcile_attempts` lives as a new column on `certificate` or in a separate tracking
  table — not decided here, since it depends on whether anything else ever needs to read a
  certificate's reconciliation history, which isn't known yet.
- The sweep interval's actual value and whether it should be configurable per environment (Ganache's
  instant finality makes stalls essentially impossible there; Amoy's real confirmation latency is
  the environment this sweep actually matters for) — a deployment-config decision, not an
  architectural one, matching the same open item `worker-event-listener-spec.md` left for
  confirmation depth.

## See also

- `docs/adr/ADR-010-reconciliation-sweep.md` — the decision this spec implements.
- `docs/architecture/worker-event-listener-spec.md` (Week 16) — the primary, event-driven path this
  sweep is the redundant backstop for.
