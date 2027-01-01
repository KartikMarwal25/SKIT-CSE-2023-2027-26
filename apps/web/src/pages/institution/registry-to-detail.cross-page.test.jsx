import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { RegistryPage } from './RegistryPage.jsx';
import { CertificateDetailPage } from './CertificateDetailPage.jsx';

/**
 * Sprint 4 close, final visual/functional QA: the second cross-page test
 * this app has had (after Week 20's verify-entry flow), aimed specifically
 * at a flow with a KNOWN, already-documented gap — RegistryPage.jsx's own
 * header comment says its mock rows use ids ('1', '2', '3') that aren't real
 * UUIDs, and CertificateDetailPage.jsx's own comment says it treats any
 * non-2xx (including the resulting 400) as a clean error message, not a
 * crash. Both comments have been true since Week 6/16 — this test is the
 * first thing that actually drives the real click-through and confirms it,
 * rather than trusting two separate comments to still agree with each other.
 */
function renderRegistryFlow() {
  return render(
    <MemoryRouter initialEntries={['/app/registry']}>
      <Routes>
        <Route path="/app/registry" element={<RegistryPage />} />
        <Route path="/app/certificate/:id" element={<CertificateDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('cross-page flow: Registry -> Certificate detail (the known mock-id gap)', () => {
  beforeEach(() => {
    global.fetch = vi.fn((url) => {
      if (url.startsWith('/api/v1/certificates/verify/')) {
        return Promise.resolve({ ok: true, json: async () => ({ outcome: 'VERIFIED' }) });
      }
      // RegistryPage's mock ids ('1', '2', '3') aren't real UUIDs — the real
      // backend's certificateIdParamSchema rejects them with a 400, exactly
      // as CertificateDetailPage.jsx's own comment already documents.
      return Promise.resolve({
        ok: false,
        status: 400,
        json: async () => ({ status: 'error', code: 'E_VALIDATION', message: 'That is not a valid certificate id.' }),
      });
    });
  });

  afterEach(() => {
    delete global.fetch;
  });

  it('clicking a registry row navigates to the detail page and shows a clean error, not a crash, for the known-invalid mock id', async () => {
    renderRegistryFlow();

    const rowLink = await screen.findByText(/Bachelor of Technology in Computer Science/i);
    fireEvent.click(rowLink);

    await waitFor(() => expect(screen.getByText('That is not a valid certificate id.')).toBeInTheDocument());
    // Confirms it's the real backend message rendered, not a generic/crashed
    // fallback — CertificateDetailPage.jsx's errorMessage state working as
    // documented, driven by a real click-through rather than assumed.
  });
});
