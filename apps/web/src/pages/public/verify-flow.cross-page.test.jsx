import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { VerifyEntryPage } from './VerifyEntryPage.jsx';
import { VerifyOutcomePage } from './VerifyOutcomePage.jsx';

/**
 * The first genuine cross-PAGE test in this app — Week 19's QA pass audited
 * every page's CSS in isolation and found nothing wrong (a real, honest
 * result, not a shortcut), but a per-page audit can't catch a bug in the
 * HANDOFF between pages: does typing a number into the entry form and
 * submitting actually navigate correctly, with the right value, and does
 * the outcome page then render correctly off a real fetch response? This
 * renders both pages together under a real `MemoryRouter`, driving actual
 * navigation — not two isolated snapshot tests that never interact.
 */
function renderVerifyFlow(initialEntries = ['/verify']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route path="/verify" element={<VerifyEntryPage />} />
        <Route path="/verify/:certificateNumber" element={<VerifyOutcomePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('cross-page flow: VerifyEntryPage submit -> VerifyOutcomePage render', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  afterEach(() => {
    delete global.fetch;
  });

  it('typing a certificate number and submitting navigates to the outcome page and renders VERIFIED', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        certificateNumber: 'SKIT-2026-000000000001',
        outcome: 'VERIFIED',
        title: 'B.Tech in Computer Science',
        holderName: 'Asha Verma',
      }),
    });
    renderVerifyFlow();

    fireEvent.change(screen.getByLabelText(/certificate number/i), {
      target: { value: 'SKIT-2026-000000000001' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^verify$/i }));

    await waitFor(() => expect(screen.getByText(/this credential is verified/i)).toBeInTheDocument());
    expect(global.fetch).toHaveBeenCalledWith('/api/v1/certificates/verify/SKIT-2026-000000000001');
  });

  it('surrounding whitespace in the typed number is trimmed before it reaches the outcome page/API call', async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ certificateNumber: 'SKIT-2026-000000000002', outcome: 'NOT_FOUND' }),
    });
    renderVerifyFlow();

    fireEvent.change(screen.getByLabelText(/certificate number/i), {
      target: { value: '  SKIT-2026-000000000002  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^verify$/i }));

    await waitFor(() => expect(screen.getByText(/no record of this certificate/i)).toBeInTheDocument());
    expect(global.fetch).toHaveBeenCalledWith('/api/v1/certificates/verify/SKIT-2026-000000000002');
  });

  it('a backend failure surfaced only on the outcome page renders DEGRADED cleanly, not a crash, after navigating from the entry form', async () => {
    global.fetch.mockResolvedValueOnce({ ok: false, json: async () => ({}) });
    renderVerifyFlow();

    fireEvent.change(screen.getByLabelText(/certificate number/i), {
      target: { value: 'SKIT-2026-000000000003' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^verify$/i }));

    await waitFor(() => expect(screen.getByText(/temporarily unavailable/i)).toBeInTheDocument());
  });

  it('submitting an empty form does not navigate at all — the entry page has no certificate number to hand off', async () => {
    renderVerifyFlow();

    fireEvent.click(screen.getByRole('button', { name: /^verify$/i }));

    // Still on the entry page — its own heading, not the outcome page's.
    expect(screen.getByText(/verify a credential/i)).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
