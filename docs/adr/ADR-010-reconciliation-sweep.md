# ADR-010: A Periodic Reconciliation Sweep Runs Alongside the Event Listener

**Status:** Accepted
**Date:** 2026-11-30
**Deciders:** Kartik Marwal (Blockchain & System Architecture)

## Context

ADR-008 settled the worker as a single process, and `worker-event-listener-spec.md` (Week 16)
designed how it reacts to `CertificateIssued`/`CertificateRevoked` events live, replaying missed
blocks on startup. That covers "the worker was down and came back." It does not cover the case
where the worker is up and running but a specific certificate's confirmation is never going to
arrive through the event stream at all — the chain call that was supposed to emit the event never
actually landed (an RPC connection dropped mid-submission, the process crashed between submitting
the transaction and recording its hash, or a transaction was submitted but silently dropped from
the mempool without reverting). None of those are "missed events" in the replay sense — there is
no event to replay, because the transaction that would have emitted it never confirmed. A
certificate stuck this way sits in `PENDING_STORAGE`/`PENDING_ANCHOR`/`ANCHORING`/`REVOKING`
forever unless something else notices and acts.

## Decision

A periodic reconciliation sweep runs alongside the event listener, inside the same worker process.
On a fixed interval, it queries for certificates that have been in a transient state
(`PENDING_STORAGE`, `PENDING_ANCHOR`, `ANCHORING`, `REVOKING`) longer than a configured stall
threshold, and acts on each one — either retrying the stalled step or failing it out, depending on
which state it's stuck in (see `docs/architecture/reconciliation-sweep-spec.md` for the per-state
handling). This is deliberately redundant with the event listener: in the common case, the sweep
finds nothing to do because the event listener already handled it. It exists for the uncommon case.

## Rationale

The event listener and the reconciliation sweep are two different mechanisms answering two
different questions. The event listener asks "did I just see a confirmation for something?" — it
is fast and reactive, but only works if a confirmation event actually arrives. The sweep asks "is
anything stuck?" — it is slow and periodic, but doesn't depend on an event ever showing up; it only
needs to look at how long a certificate has sat in a non-terminal state. Neither one alone is
sufficient: an event-listener-only design has no recovery path for a transaction that never
confirms at all; a sweep-only design would leave every certificate waiting for the sweep interval
even when a confirmation event arrives instantly. Running both, with the sweep treated as the
backstop rather than the primary path, gets fast confirmation in the common case and a bounded
worst-case recovery time in the uncommon one.

## Consequences

- Every transient state needs a stall threshold and a defined recovery action, not just a "this
  should be quick" assumption — `reconciliation-sweep-spec.md` has to specify one for each of the
  four transient states, not just the anchor step.
- The sweep needs its own attempt-counting per certificate (a certificate that keeps failing to
  reconcile must eventually be given up on and moved to `FAILED`, not retried forever) — an
  unbounded retry loop would be worse than the stuck state it's trying to fix.
- Because both the event listener and the sweep can call `lifecycleService.transition()` for the
  same certificate, the sweep's queries must only ever pick up certificates that are *actually*
  still in the transient state at query time (rule D5 already guarantees `lifecycleService` itself
  won't double-transition, but the sweep still needs to not waste a retry attempt racing something
  the listener is about to handle anyway — see the spec's note on this).
- This is still design-only, same as Week 16's event-listener spec: `apps/worker` doesn't exist in
  this build yet, so there is no running sweep to test against. The spec exists so implementing it
  later is translation, not design-while-coding.

## Alternatives considered

- **Rely on the event listener alone, with a longer subscription reconnect/replay window** —
  rejected: this only recovers from the worker being down, not from a transaction that never
  confirms in the first place. No replay window fixes an event that will never be emitted.
- **Let the API layer poll for confirmation on each request that touches a pending certificate** —
  rejected for the same reason ADR-008 rejected API-level polling for the worker's job generally:
  it couples recovery latency to whichever request happens to ask, and duplicates the same "is this
  actually stuck" logic across every API instance instead of having it in one place.
- **Make the sweep interval very short (near-continuous) instead of a fixed periodic sweep** —
  rejected: the sweep is a safety net for a rare failure mode (a dropped transaction), not the
  primary confirmation path; running it near-continuously would mean it competes for the same
  RPC/DB resources as the actual event listener for no real benefit, since a stalled certificate
  being caught a minute later instead of a second later is not meaningfully worse.

## See also

- `docs/architecture/reconciliation-sweep-spec.md` — the per-state sweep logic this decision
  authorizes.
- `docs/architecture/worker-event-listener-spec.md` (Week 16) — the primary, event-driven
  confirmation path this sweep is redundant with.
- `docs/adr/ADR-008-worker-singleton.md` — already forward-referenced "the reconciliation sweep (a
  periodic poll, independent of the live event listener)" as the reason a down worker doesn't lose
  anything; this ADR is that reference made concrete.
