# Sprint 4 security-test findings — consolidated, logged for triage

Every finding below was already surfaced and evidenced somewhere in Sprint 4's own work (Weeks
12-20) — this document doesn't introduce new testing, it pulls what's scattered across READMEs,
code comments, and test files into one place with a severity, the evidence, and a recommended next
step, so "what's actually still open from a security standpoint" is answerable by reading one
document instead of re-deriving it from a dozen weeks of history.

## SEC-01 — `POST /certificates` has no authentication or role check at all
**Severity: High.** **Status: Open, not triaged for a fix yet.**

Confirmed directly in `certificates.routes.js`: `router.post('/', issuancePerHour, async (req, res,
next) => {...})` takes no `requireAuth` at all — unlike `POST /:certificateNumber/revoke`, which
does. `access-control.test.js` (Week 15) tests this explicitly and by name
("Access control — known gap (not a bug to silently work around)"): both a completely unauthenticated
request AND a request presenting a `student` role both get a real `202` and trigger a real on-chain
`issueCertificate()` call. Anyone who can reach this API can mint a certificate attributed to the
one hardcoded demo institution (see SEC-02).

**Recommended action:** requires the same `requireAuth` + institution-role check
`POST /:certificateNumber/revoke` already has — blocked on the same missing piece SEC-02 depends on
(resolving an authenticated caller to a real institution), not just adding a middleware call.

## SEC-02 — every issued certificate is attributed to one hardcoded institution, regardless of caller
**Severity: High (tied to SEC-01).** **Status: Open, explicitly flagged since introduction (Week 14).**

`issuanceService.js`'s own header comment: `PLACEHOLDER_INSTITUTION_CODE = 'SKIT'` — "every
certificate issued through this path is attributed to the project's one demo institution" because
resolving a caller's real `institution_id` needs auth + institution lookup, neither wired to this
route. Combined with SEC-01 (no auth check at all on this route), this means the identity attached to
every issued certificate today is not connected to who actually called the endpoint in any way.

**Recommended action:** the real fix for SEC-01 and SEC-02 is one piece of work, not two — wiring
`requireAuth` + institution resolution into the issuance path together.

## SEC-03 — TAMPERED is a defined outcome with no code path that can ever produce it
**Severity: Medium (a gap in coverage, not an exploitable hole).** **Status: Open, explicitly
flagged since Week 12 (contract), reiterated in `docs/architecture` since.**

`SecureCredRegistry.sol`'s own NatSpec on `verifyCertificate()`: a tampered document's hash "looks
identical to 'never issued at all'" from an on-chain lookup keyed by hash alone — TAMPERED requires
comparing a freshly-computed hash against the certificate's ORIGINAL hash by certificate NUMBER, an
off-chain comparison that needs a document-upload verification flow (§5.5/UX-OPEN-3) that doesn't
exist. A verifier who alters a document today gets NOT_FOUND, not TAMPERED — a materially different
message ("we have no record of this" vs. "this specific document doesn't match what was issued") for
what could be a deliberate forgery attempt.

**Recommended action:** not fixable without the document-upload flow existing first — tracked as a
feature dependency, not a code defect in what exists today.

## SEC-04 — in-memory rate limiting is per-process, and DP-06's two-instance setup makes that concrete
**Severity: Medium.** **Status: Open, a known architectural tradeoff, worth explicit triage
awareness now that Week 20 actually ran two instances.**

`rate-limiter.mw.js`'s own header comment: "no Redis dependency, so it only offers per-process
limits." Week 20's real DP-06 test (`dp06-load-test.integration.test.js`) made this concrete rather
than theoretical: two real instances genuinely each enforce their OWN independent 30/min-per-IP
verify limit — meaning the effective combined ceiling for one caller across N instances is N × 30,
not 30. A caller who can reach multiple instances directly (rather than through a single
load-balanced entry point) can multiply their effective rate-limit budget by however many instances
exist behind it.

**Recommended action:** either an explicit product decision that per-process limiting is acceptable
at current scale (the codebase's own comment already argues real request volume doesn't justify
Redis complexity yet), or a shared-store rate limiter (Redis or equivalent) if the API is ever
deployed in a way callers can address instances individually rather than only through a load
balancer that itself enforces a global ceiling.

## SEC-05 — the institution-portal "auth token" field is a real gap disguised as a dev convenience
**Severity: Medium.** **Status: Open, explicitly flagged since introduction (Week 16).**

`CertificateDetailPage.jsx`'s revoke form has a plain text field labelled "Institution auth token
(dev — no sign-in flow exists yet)" — a real Bearer token, typed in by hand, with no real sign-in UI
anywhere in this build to have produced it legitimately. This isn't a bug in what's built (it's
honestly labeled as a stand-in), but it means the institution portal today has no real session
boundary at the UI layer at all — anyone who obtains a valid token by any means can paste it in and
act as that institution from any browser.

**Recommended action:** depends on a real sign-in flow (Clerk-based, per the project's stack) being
built for the institution portal — tracked as a feature dependency of the frontend, not a backend
code defect.

## SEC-06 (informational, not a defect) — any registered issuer can revoke any certificate, not only ones they issued
**Severity: Informational — this is a deliberate, documented design choice.** **Status: Closed, no
action — logged here for triage visibility, not as an open item.**

`SecureCredRegistry.sol`'s `revokeCertificate()` NatSpec states this is intentional: "matching the
real project's later design (an institution's registrar staff can turn over; the certificate
shouldn't become unrevokable because the original signer left)." Included in this log so a future
security review doesn't have to re-derive whether this was deliberate.

## Summary table

| ID | Area | Severity | Status |
|---|---|---|---|
| SEC-01 | `POST /certificates` — no auth/role check | High | Open |
| SEC-02 | Issuance attributed to a hardcoded institution | High | Open |
| SEC-03 | TAMPERED unreachable | Medium | Open (feature-dependent) |
| SEC-04 | Per-process rate limiting under multi-instance deployment | Medium | Open (design decision needed) |
| SEC-05 | No real institution sign-in / session boundary | Medium | Open (feature-dependent) |
| SEC-06 | Any issuer can revoke any certificate | Informational | Closed — intentional |

## See also

- `apps/api/src/routes/access-control.test.js` (Week 15) — SEC-01's direct evidence.
- `apps/api/src/services/issuanceService.js` (Week 14) — SEC-02's direct evidence.
- `contracts/src/SecureCredRegistry.sol` — SEC-03 and SEC-06's direct evidence (NatSpec comments).
- `apps/api/src/middleware/rate-limiter.mw.js`, `apps/api/src/routes/dp06-load-test.integration.test.js` (Week 20) — SEC-04's direct evidence.
- `apps/web/src/pages/institution/CertificateDetailPage.jsx` (Week 16) — SEC-05's direct evidence.
