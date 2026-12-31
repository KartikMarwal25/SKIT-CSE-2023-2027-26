# Sprint 4 close — blockchain layer freeze

Sprint 4's contract interface (`SecureCredRegistry.sol`, unchanged since Week 15's storage-packing
pass) is frozen as of this week. Nothing in `contracts/src/` changes for the rest of Sprint 4;
Sprint 5's security-hardening work starts from exactly this ABI.

## The frozen interface

`SecureCredRegistry` — `contracts/src/SecureCredRegistry.sol`, Solidity 0.8.36.

**Functions:**

| Function | Access | Purpose |
|---|---|---|
| `registerIssuer(address issuer)` | `onlyOwner` | Grants issuance/revocation permission |
| `deregisterIssuer(address issuer)` | `onlyOwner` | Revokes it (no-op if not currently registered) |
| `issueCertificate(bytes32 certificateHash, string ipfsCid)` | `onlyIssuer` | Anchors a new certificate |
| `revokeCertificate(bytes32 certificateHash, string reason)` | `onlyIssuer` | Permanently revokes one (BR-03/FR-REV-005 — see `contracts/test/revocation-permanence.test.js`, Week 17) |
| `verifyCertificate(bytes32 certificateHash)` | public view | Returns one of `VerificationOutcome`'s 4 values |
| `owner()` / `isIssuer(address)` / `certificates(bytes32)` | public view | Auto-generated getters |

**Events:** `CertificateIssued`, `CertificateRevoked`, `IssuerRegistered`, `IssuerDeregistered`.

**Custom errors:** `CertificateAlreadyExists`, `CertificateNotFound`, `AlreadyRevoked`,
`EmptyReason`, `NotOwner`, `NotIssuer`, `ZeroAddress`.

**Enums:** `CertificateStatus` (7 values, `PENDING_STORAGE`…`FAILED` — mirrors
`packages/shared/src/constants.js`'s `CERT_STATE`), `VerificationOutcome` (`VERIFIED`, `REVOKED`,
`TAMPERED`, `NOT_FOUND` — `TAMPERED` structurally unreachable from this function alone; see
`sprint4-security-findings-consolidated.md`, SEC-03, Week 20).

Full ABI: `contracts/deployments/ganache.json` (this week's fresh reference deployment, included
below) or regenerate with `npm run compile --workspace=contracts` +
`npx hardhat run scripts/deploy.js --network <name>`.

## Deployed addresses

| Network | Address | Status |
|---|---|---|
| `ganache` (local, deterministic) | `0xe78A0F7E598Cc8b0Bb87894B0F60dD2a88d6a8Ab` | Redeployed fresh this week as the Sprint 4 close reference — see `contracts/deployments/ganache.json` in this folder. Deterministic Ganache mode means any developer running `npm run ganache && npx hardhat run scripts/deploy.js --network ganache` from a freshly-started instance gets this same address (deployer is always the first deterministic account, at nonce 0). |
| `amoy` (public testnet) | Not deployed under this interface. | The real project's `.env`/`contracts/deployments/amoy.json` (outside this weekly-work strand) hold a DIFFERENT, more mature contract (`anchorCertificate`/`checkCertificate`, a boolean-based design rather than this sprint's 7-state enum) — verified live and read-only in Week 19's `amoy-worker-integration-note.md`, but that is not a deployment of Sprint 4's own `issueCertificate`/`verifyCertificate`/`revokeCertificate` interface. Deploying THIS interface to a public testnet has not happened in this build — stated plainly rather than implying otherwise. |
| `mainnet` | Not deployed. | No mainnet deployment exists or is planned within Sprint 4. `chain.adapter.js`'s `CONFIRMATIONS_REQUIRED.mainnet = 30` (Week 18) exists so the map is complete ahead of that eventually happening, not because it already has. |

## What's explicitly NOT frozen

- The worker (`apps/worker`) still doesn't exist — `worker-event-listener-spec.md` (Week 16) and
  `reconciliation-sweep-spec.md` (Week 17) remain design-only. Sprint 5/6 work, not Sprint 4's.
- Whether the full 7-state `CertificateStatus` enum belongs on-chain at all, versus just the
  terminal `ACTIVE`/`REVOKED` distinction — the contract's own top-level NatSpec has called this
  "under review" since Week 3 and that review hasn't concluded. Freezing the interface for Sprint 4
  close doesn't mean this question is settled, only that it isn't being revisited mid-sprint.

## See also

- `contracts/test/` — the full test suite this interface is verified against (27 passing as of
  Week 17's `revocation-permanence.test.js`, unchanged since).
- `docs/GAS_PROFILE.md` (Week 15) — the measured gas costs for this exact interface.
- `docs/testing/sprint4-security-findings-consolidated.md` (Week 20) — SEC-03 and SEC-06 concern
  this contract directly.
