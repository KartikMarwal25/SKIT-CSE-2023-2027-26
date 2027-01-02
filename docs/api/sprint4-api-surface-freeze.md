# Sprint 4 close — API surface freeze

The full, factual state of every `apps/api` route as of Week 20, superseding `api-reference.md`
(Week 8's Sprint 2 handoff snapshot — kept as history, not updated). Nothing in `apps/api/src/routes`
changes for the rest of Sprint 4; Sprint 5's security-hardening work starts from exactly this surface.

## `GET /api/v1/health`

No auth, no rate limit. `200 {"status":"ok","postgres":"ok"}` if Postgres answers, `503
{"status":"error","postgres":"down"}` otherwise. Unchanged since Week 1.

## `POST /api/v1/certificates`

**Auth: none. Rate limit: `issuancePerHour` (60/hr per institution — but see below).**

Body validated against `issuanceRequestSchema` (`holderName`, `holderEmail`, `enrollmentNumber`,
`title`, `certificateType`, `course`, `gradeOrResult?`, `issueDate`, `attributes?` — the last
shaped per `certificateType`). Valid payload → `202 {certificateNumber, certificateHash, txHash,
status: 'PENDING_ANCHOR'}`, having actually submitted a real on-chain `issueCertificate`
transaction (Week 14). Invalid payload → `400 E_VALIDATION` with a `fields` array.

**Known gap (SEC-01/SEC-02, `docs/testing/sprint4-security-findings-consolidated.md`):** no
`requireAuth` at all on this route — anyone who can reach the API can trigger a real on-chain
issuance. Every certificate issued through it is attributed to a hardcoded placeholder institution
(`issuanceService.js`'s `PLACEHOLDER_INSTITUTION_CODE`), not resolved from a real caller identity.
No certificate row is persisted to the database from this call either — the returned
`certificateNumber`/`certificateHash` exist only in the response and on-chain, not yet queryable by
`GET /:id` or `GET /verify/:certificateNumber` until the DB-persistence piece both of those
endpoints' own history has repeatedly flagged is built.

## `GET /api/v1/certificates/verify/:certificateNumber`

**Auth: none (public by design — the whole point of on-chain verification). Rate limit:
`verifyPerMinute` (30/min) + `verifyPerHour` (600/hr), stacked, both per IP.**

`:certificateNumber` validated against the DP-01 format regex. Looks up the certificate by number;
if found, calls the real chain adapter's `verifyCertificate()`. Always `200`, body
`{certificateNumber, outcome, title?, holderName?}` — `outcome` is one of `VERIFIED` / `REVOKED` /
`NOT_FOUND` (never `TAMPERED` — see SEC-03) for a normal call, or the route returns `503
E_CHAIN_UNAVAILABLE` if the chain itself is unreachable (FR-VER-006 — real, unmocked coverage since
Week 19's `degraded-state.integration.test.js`).

## `POST /api/v1/certificates/:certificateNumber/revoke`

**Auth: `requireAuth` + `ROLE.INSTITUTION` check. Rate limit: `revokePerHour` (20/hr per
institution).**

Body: `{reason}` (10-160 chars, `revocationRequestSchema`). `401 E_UNAUTHENTICATED` with no/invalid
token, `403 E_FORBIDDEN` for a non-institution role, `400 E_VALIDATION` for a bad reason or
certificate number, `404 E_NOT_FOUND` for an unknown certificate number. A legitimate request
submits a real on-chain `revokeCertificate` transaction → `200 {certificateNumber, txHash}`. This is
the one issuance/revocation-adjacent route that DOES have a real role check — see
`access-control.test.js` for the full boundary matrix.

## `GET /api/v1/certificates/:id`

**Auth: none. No rate limit.** `:id` must be a UUID (`400 E_VALIDATION` otherwise). Returns the
certificate's DB row (`certificateId`, `certificateNumber`, `title`, `certificateType`,
`issueDate`, `status`, `holderName`, `holderEmail`, `certificateHash`, `attributes`) or `404
E_NOT_FOUND`. `ipfsCid`/`txHash` are not part of the response shape — nothing writes them yet (same
DB-persistence gap as `POST /`).

## `GET /api/v1/auth/me`

**Auth: `requireAuth`. Rate limit: `authPerMinute` (10/min per IP).** Returns
`{userId, role}` from the verified Clerk token, or `401 E_UNAUTHENTICATED`. First and only route
that exercises `clerk.adapter.js`'s real `verifyToken` end to end.

## `GET /api/v1/transactions/:transactionHash`

**Auth: none. No rate limit.** `:transactionHash` must be a `0x`-prefixed 32-byte hex string (`400
E_VALIDATION` otherwise). Returns `{transactionHash, transactionType, status, blockNumber,
confirmations, revertReason}` from `blockchain_transaction`, or `404 E_NOT_FOUND`. Added Week 17
— see `transactionStatusService.js`'s own header comment for why this will 404 against every
`txHash` the other routes currently return: nothing inserts a `blockchain_transaction` row yet
(same root DB-persistence gap as `POST /certificates` and `GET /:id`).

## Error envelope and current catalogue

Every non-2xx response: `{"status":"error","code":"...","message":"...","fields"?:[...]}`
(`error-handler.mw.js`, from an `AppError`). Codes actually reachable by what's built, per
`packages/shared/src/constants.js`:

| Code | HTTP | Reachable from |
|---|---|---|
| `E_VALIDATION` | 400 | Any schema-validated body/param |
| `E_NOT_FOUND` | 404 | `GET /:id`, `GET /transactions/:hash`, revoke on an unknown number |
| `E_DUPLICATE_CERTIFICATE` | 409 | Not currently reachable via any route (only the contract's own guard) |
| `E_ALREADY_REVOKED` | 409 | Revoke on an already-revoked certificate |
| `E_ILLEGAL_TRANSITION` | 409 | Not currently reachable via any route (`lifecycleService` isn't wired to any route yet — only tested directly, Week 18) |
| `E_UNAUTHENTICATED` | 401 | `GET /auth/me`, revoke without a token |
| `E_FORBIDDEN` | 403 | Revoke as a non-institution role |
| `E_RATE_LIMITED` | 429 | Any rate-limited route past its threshold |
| `E_CHAIN_UNAVAILABLE` | 503 | Verify/revoke when the RPC is unreachable |
| `E_PINATA_FAILED` / `E_IPFS_UNAVAILABLE` | 500 / 503 | `pinata.adapter.js` only — not wired to any route yet |
| `E_INTERNAL` | 500 | Anything unmapped |

## DP-02 rate limits, current state

| Limiter | Rate | Key | Mounted on |
|---|---|---|---|
| `verifyPerMinute` | 30/min | IP | `GET /verify/:certificateNumber` |
| `verifyPerHour` | 600/hr | IP | same, stacked |
| `authPerMinute` | 10/min | IP | `GET /auth/me` |
| `issuancePerHour` | 60/hr | institution (falls back to IP — no institution resolved yet, see SEC-02) | `POST /certificates` |
| `revokePerHour` | 20/hr | institution | `POST /:certificateNumber/revoke` |

Per-process only (no shared store) — see SEC-04 for what that means once more than one instance is
deployed, confirmed concretely by Week 20's real two-instance `dp06-load-test.integration.test.js`.

## What Sprint 5 needs to wire together (carried over, still true)

1. DB persistence for issuance — a `certificate` row insert + `blockchain_transaction` row insert,
   so `GET /:id`, `GET /verify/:certificateNumber`'s title/holder fields, and
   `GET /transactions/:hash` all have something real to return for a certificate issued through
   `POST /certificates` (not a new gap — restated here because it's the single thing three
   different endpoints in this freeze all cite as the reason their response is incomplete).
2. Auth + role check on `POST /certificates` (SEC-01/SEC-02).
3. The worker, to actually move certificates out of `PENDING_ANCHOR`/`ANCHORING`/`REVOKING` — every
   route above that returns a certificate's `status` can currently only ever show it stuck in a
   transient state, since nothing calls `lifecycleService.transition()` from anywhere in this API.

## See also

- `docs/api/api-reference.md` (Week 8) — the earlier, now-superseded Sprint 2 snapshot; kept as
  history.
- `docs/testing/sprint4-security-findings-consolidated.md` (Week 20) — SEC-01, SEC-02, SEC-04.
