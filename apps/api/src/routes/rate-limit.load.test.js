import { describe, it, expect, jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import { errorHandler } from '../middleware/error-handler.mw.js';
import { createRateLimiter, byIp } from '../middleware/rate-limiter.mw.js';

/**
 * DP-02 thresholds under REAL sustained/concurrent traffic — a genuinely
 * different test setup from rate-limiter.mw.test.js (Week 11), which fires
 * requests in a tight, purely synchronous for-loop calling the middleware
 * function directly. These tests fire real concurrent HTTP requests (via
 * supertest + Promise.all) through the actual mounted Express app, so
 * requests are genuinely interleaved by the event loop across real async
 * work (JSON parsing, the route handler's own await points) rather than
 * synchronously back-to-back — the scenario that would actually expose a
 * counting race if createRateLimiter's Map-based counter weren't safe under
 * concurrent access the way a naive read-check-write pattern can fail to be
 * in other environments.
 */
const chainAdapter = { issueCertificate: jest.fn(), verifyCertificate: jest.fn(), revokeCertificate: jest.fn() };
const fakeRequireAuth = (req, _res, next) => {
  req.auth = { userId: 'test-user', role: null };
  next();
};

const mockFindByCertificateNumber = jest.fn().mockResolvedValue(undefined); // always NOT_FOUND — fast, no chain call
jest.unstable_mockModule('../repositories/certificate.repo.js', () => ({
  findById: jest.fn(),
  findByCertificateNumber: mockFindByCertificateNumber,
  updateStatus: jest.fn(),
}));

const { createCertificatesRouter } = await import('./certificates.routes.js');
const { createAuthRouter } = await import('./auth.routes.js');

const app = express();
app.use(express.json());
app.use('/api/v1/certificates', createCertificatesRouter({ chainAdapter, requireAuth: fakeRequireAuth }));
app.use('/api/v1/auth', createAuthRouter({ requireAuth: fakeRequireAuth }));
app.use(errorHandler);

/** Fires `count` real concurrent requests to `url` against the real app, returns their statuses. */
async function fireConcurrent(url, count) {
  const responses = await Promise.all(Array.from({ length: count }, () => request(app).get(url)));
  return responses.map((r) => r.status);
}

describe('DP-02 rate limits under real concurrent traffic through the actual app', () => {
  it('GET /certificates/verify/:certificateNumber allows exactly 30 concurrent requests, rate-limits the rest (30/min)', async () => {
    const statuses = await fireConcurrent('/api/v1/certificates/verify/SKIT-2026-000000000001', 45);

    const allowed = statuses.filter((s) => s === 200);
    const limited = statuses.filter((s) => s === 429);

    expect(allowed).toHaveLength(30);
    expect(limited).toHaveLength(15);
    // Every one of the 45 concurrent requests was counted exactly once —
    // neither dropped nor double-counted by the concurrent access.
    expect(allowed.length + limited.length).toBe(45);
  });

  it('GET /auth/me allows exactly 10 concurrent requests, rate-limits the rest (10/min) — a different limiter instance, same guarantee', async () => {
    const statuses = await fireConcurrent('/api/v1/auth/me', 25);

    const allowed = statuses.filter((s) => s === 200);
    const limited = statuses.filter((s) => s === 429);

    expect(allowed).toHaveLength(10);
    expect(limited).toHaveLength(15);
  });
});

/**
 * A real wall-clock window-reset test — complementary to Week 11's fake-timer
 * version. Uses a dedicated short-window limiter (not the real DP-02 values,
 * which would make a real-time test take a full minute) mounted in its own
 * throwaway app, so "sustained traffic across a real window boundary" is
 * observed with genuine elapsed time and genuine concurrency, not simulated
 * time.
 */
describe('createRateLimiter under sustained real-time concurrent traffic (real timers, not faked)', () => {
  it('a fresh window genuinely opens up after windowMs of real elapsed time, under concurrent bursts on both sides', async () => {
    const WINDOW_MS = 300;
    const limiter = createRateLimiter({ windowMs: WINDOW_MS, max: 5, keyFn: byIp });
    const miniApp = express();
    miniApp.get('/ping', limiter, (req, res) => res.status(200).json({ ok: true }));
    miniApp.use(errorHandler);

    const firstBurst = await Promise.all(Array.from({ length: 8 }, () => request(miniApp).get('/ping')));
    const firstAllowed = firstBurst.filter((r) => r.status === 200);
    const firstLimited = firstBurst.filter((r) => r.status === 429);
    expect(firstAllowed).toHaveLength(5);
    expect(firstLimited).toHaveLength(3);

    await new Promise((resolve) => setTimeout(resolve, WINDOW_MS + 50));

    const secondBurst = await Promise.all(Array.from({ length: 8 }, () => request(miniApp).get('/ping')));
    const secondAllowed = secondBurst.filter((r) => r.status === 200);
    expect(secondAllowed).toHaveLength(5);
  }, 10000);
});
