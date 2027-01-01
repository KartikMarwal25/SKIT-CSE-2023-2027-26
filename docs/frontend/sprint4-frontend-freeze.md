# Sprint 4 close — frontend integration freeze and final visual QA

`apps/web`'s route table and component set are frozen as of this week. Nothing in `apps/web/src`
changes for the rest of Sprint 4.

## Route table (`App.jsx`, unchanged since Week 9)

| Route | Page | Auth |
|---|---|---|
| `/verify` | `VerifyEntryPage` | None |
| `/verify/:certificateNumber` | `VerifyOutcomePage` | None |
| `/app` → redirects to `/app/registry` | — | None (no sign-in flow exists — see SEC-05) |
| `/app/registry` | `RegistryPage` | None |
| `/app/issue` | `IssuePage` | None |
| `/app/certificate/:id` | `CertificateDetailPage` | None |
| `/me` | `GalleryPage` | None |
| `/me/credential/:id` | `SharePanelPage` | None |

Every route is reachable with no session check anywhere in the frontend — consistent with SEC-05
(`docs/testing/sprint4-security-findings-consolidated.md`, Week 20): there is no real sign-in UI to
gate behind yet, so this isn't a frontend regression, it's the same already-tracked gap.

## Component inventory

**Pages:** `VerifyEntryPage`, `VerifyOutcomePage`, `RegistryPage`, `IssuePage`,
`CertificateDetailPage`, `InstitutionLayout`, `GalleryPage`, `SharePanelPage` — 8 total.

**Shared components:** `Card`, `Button`, `FormField`, `Table`, `NavShell`, `EmptyState`, `Skeleton`,
`StateChip`, `CredentialCard`, `QrScanner`, `CopyableValue`, `BlockchainProofPanel` — 12 total.

**Lib:** `downloadBlob.js`.

## Final visual/functional QA — consolidated result

This is the third and final QA pass of Sprint 4, closing out what the first two started:

| Pass | Week | Scope | Result |
|---|---|---|---|
| Per-page CSS/responsive audit | 19 | Every page/component against a 320px checklist | Zero defects |
| Cross-page functional test #1 | 20 | `VerifyEntryPage` → `VerifyOutcomePage` handoff | Zero defects; new Vitest/RTL infrastructure added |
| Cross-page functional test #2 | 21 (this week) | `RegistryPage` → `CertificateDetailPage`, specifically the known mock-id gap | Confirmed working as documented — a real click-through, not just trusting two separate comments to agree |

No defects found across all three passes, spanning both CSS-level and functional/cross-page
checks. Nothing in this freeze required a last-minute fix. The full Vitest suite (both cross-page
test files) and the production build are both re-verified clean this week — see the commit log.

## What's explicitly NOT frozen / carried into Sprint 5

- `NavShell` is still rendered with no real navigation links anywhere (`<NavShell />`, no
  `children`) — real per-portal navigation was always scoped to land once each dashboard shell
  existed; it still hasn't, and isn't part of this freeze.
- `RegistryPage`/`GalleryPage`'s roster data is still `MOCK_CERTIFICATES`/`MOCK_CREDENTIALS` —
  blocked on the same "list my certificates" endpoint that's never existed, itself blocked on the
  DB-persistence gap `sprint4-api-surface-freeze.md` (Week 21, Jaideep) restates as the single
  biggest carry-over into Sprint 5.
- No document-upload UI exists for TAMPERED detection (SEC-03) — unchanged all sprint.

## See also

- `docs/testing/week19-responsive-qa-report.md`, `docs/testing/week20-cross-flow-defect-fix-report.md`
  — the first two QA passes this consolidates.
- `docs/api/sprint4-api-surface-freeze.md` (Week 21, Jaideep) — the backend counterpart, and the
  source of the DB-persistence gap referenced above.
