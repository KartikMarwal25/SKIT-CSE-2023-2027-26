# Cross-browser / responsive QA pass — 320px mobile layout (Week 19)

## Methodology, stated honestly

The plan was to drive this through an actual browser at a 320px viewport. That wasn't available in
the environment this pass was done in — no interactive browser session could be opened against the
dev server this week. Rather than skip the task or claim a visual pass that didn't happen, this is a
**manual code-level audit**: every page and every shared component in `apps/web/src` was read
against the specific set of CSS patterns that actually break at narrow viewports —

- A fixed pixel **width** (`w-[Npx]`) that doesn't shrink, as opposed to `max-w-[Npx]` (which caps
  but still shrinks) or `w-full` (which always fills its parent).
- A `flex` row with multiple children and no `flex-wrap`, which forces horizontal overflow once the
  children's combined width exceeds the viewport.
- A wide element (a table, in particular) with no dedicated horizontal-scroll container, which forces
  the whole *page* to scroll sideways instead of just that element.
- Text that can't break (long hashes, long titles) inside a flex child with no `min-w-0` — the classic
  flexbox gotcha where a child refuses to shrink below its content's natural width no matter what its
  container allows.

This audit is real work with a real, checkable result (every file below was actually read, not
assumed) — it's just a different kind of real work than clicking through a resized browser window
would have been. If a live browser becomes available in a future week, an actual visual pass — real
rendering, real touch-target tap testing, real font-rendering edge cases — is still worth doing on
top of this; a code audit can't catch everything a rendered page can (e.g. actual computed line-wrap
points, browser-specific form-control sizing).

## Findings, by area

### Public flows — `VerifyEntryPage.jsx`, `VerifyOutcomePage.jsx`, `QrScanner.jsx`
All three use `w-full max-w-[…]px` on their card containers (420px / 480px), never a bare fixed
width — at 320px they render at `100% - padding`, not clipped or overflowing. `QrScanner`'s video
element is `w-full max-w-[320px]`, so it naturally fills the available width at exactly this
viewport size without overflowing it. No issues.

### Institution flows — `InstitutionLayout.jsx`, `NavShell.jsx`, `IssuePage.jsx`, `RegistryPage.jsx`, `Table.jsx`
`NavShell` already uses `flex-wrap` on both the header and the nav row, so it can't force horizontal
overflow even once real navigation links are wired in (they aren't yet — `<NavShell />` is rendered
with no children in `InstitutionLayout.jsx`, a known, already-flagged gap unrelated to responsiveness).
`IssuePage`'s form is `flex flex-col` throughout — every field stacks vertically, none are
side-by-side, so there's no horizontal squeeze to begin with. `Table.jsx` is the one component in
this codebase that legitimately needs a min-width wider than 320px (`min-w-[480px]`, so table cells
stay legible) — and it's correctly wrapped in its own `overflow-x-auto` container, so that width
scrolls *within* the table's own box rather than widening the page. This is the single place in the
app where 320px genuinely can't show everything without scrolling, and it's handled the deliberately
correct way, already documented in the component's own header comment since Week 6.

### Institution flows continued — `CertificateDetailPage.jsx`, `BlockchainProofPanel.jsx`
The header row (`title` + `StateChip`) uses `flex-col ... sm:flex-row`, i.e. it explicitly stacks
below the `sm` breakpoint (640px) rather than trying to fit a title and a badge on one line at 320px.
`BlockchainProofPanel`'s `CopyableValue` rows use `min-w-0` on the value's flex child specifically so
a long hash truncates/wraps instead of forcing the row wider than its container — the exact flexbox
gotcha this audit was checking for, already handled correctly.

### Student flows — `GalleryPage.jsx`, `SharePanelPage.jsx`, `CredentialCard.jsx`
`CredentialCard`'s title/badge row is `flex flex-wrap` with `min-w-0` on the title's wrapper — a long
credential title wraps onto its own line instead of pushing the status chip off-screen.
`SharePanelPage` uses the same `flex-col ... sm:flex-row` stacking pattern as
`CertificateDetailPage`. `GalleryPage`'s list container is `max-w-[720px]`, shrinking correctly.

### Shared components — `Card.jsx`, `FormField.jsx`, `EmptyState.jsx`, `Skeleton.jsx`, `StateChip.jsx`, `index.css`
`Card` has no width rule of its own at all — it fills whatever parent it's in, so it can never be the
source of an overflow. `FormField`'s inputs are `w-full` with a `min-h-[44px]` tap target (already
comfortably touch-friendly at any viewport). `StateChip` falls back to a default tone for any
unrecognized state string (`?? DEFAULT_TONE`) rather than rendering `undefined` classes — not a
responsive-layout finding, but confirmed while reading the component regardless. `index.css`'s
`@theme` block defines color tokens only — no global width/overflow rules that could affect layout
at any viewport.

## Result

**Zero layout defects found.** Every page and shared component already handles 320px correctly —
`flex-wrap`, `flex-col → sm:flex-row`, `max-w-[…]` (never a bare fixed `w-[…]`), `min-w-0` on
truncatable flex children, and `overflow-x-auto` on the one genuinely-wide element (the certificate
table) are all already in place, consistently, across every page built through Week 18. No commits
this week change any component's markup or classes — the deliverable is this audit and its written
result, not a fix for something that, on inspection, isn't broken.
