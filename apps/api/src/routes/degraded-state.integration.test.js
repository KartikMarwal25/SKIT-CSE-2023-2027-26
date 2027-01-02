import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';

/**
 * FR-VER-006 end-to-end, server-side: proves the DEGRADED path through the
 * REAL stack, not a mocked chainAdapter standing in for it.
 * certificates.routes.test.js (Week 4-14) always mocks chainAdapter itself,
 * so it has only ever proven the route calls whatever chainAdapter it's
 * given — never that the REAL chain.adapter.js actually produces
 * E_CHAIN_UNAVAILABLE when the chain genuinely can't be reached, or that the
 * real app.js/container.js wiring carries that all the way out to a 503 HTTP
 * response. This file exercises the real createApp() (real chain.adapter.js,
 * real error-handler.mw.js), pointed at a real but deliberately unreachable
 * RPC endpoint (127.0.0.1:1 — a loopback port nothing listens on, so the
 * connection is refused immediately rather than hanging for the full 8s
 * CHAIN_CALL_TIMEOUT_MS). Only certificate.repo.js is mocked, so the route
 * reaches the real chain call without needing a real Postgres schema for a
 * test that isn't about the database.
 */
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../../..');
const DEPLOYMENT_FILE = path.join(REPO_ROOT, 'contracts', 'deployments', 'ganache.json');

const deploymentAvailable = fs.existsSync(DEPLOYMENT_FILE);
const describeIfDeployment = deploymentAvailable ? describe : describe.skip;

const mockFindByCertificateNumber = jest.fn();
jest.unstable_mockModule('../repositories/certificate.repo.js', () => ({
  findById: jest.fn(),
  findByCertificateNumber: mockFindByCertificateNumber,
  updateStatus: jest.fn(),
}));

let app;
let previousEnv;

describeIfDeployment('GET /certificates/verify/:certificateNumber — FR-VER-006 degraded state, real stack', () => {
  beforeAll(async () => {
    previousEnv = {
      CHAIN_NETWORK: process.env.CHAIN_NETWORK,
      CHAIN_RPC_URL: process.env.CHAIN_RPC_URL,
      CUSTODIAN_PRIVATE_KEY: process.env.CUSTODIAN_PRIVATE_KEY,
    };
    process.env.CHAIN_NETWORK = 'ganache';
    // A real loopback port nothing listens on — a genuine, immediate
    // connection refusal, not a simulated/mocked failure.
    process.env.CHAIN_RPC_URL = 'http://127.0.0.1:1';
    delete process.env.CUSTODIAN_PRIVATE_KEY;

    const { createApp } = await import('../app.js');
    app = createApp();
  });

  afterAll(() => {
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('returns 503 E_CHAIN_UNAVAILABLE when the RPC is genuinely unreachable, not a hang or a 500', async () => {
    mockFindByCertificateNumber.mockResolvedValueOnce({
      certificate_hash: 'a'.repeat(64),
      title: 'B.Tech in Computer Science',
      holder_name: 'Asha Verma',
    });

    const res = await request(app).get('/api/v1/certificates/verify/SKIT-2026-000000000030');

    expect(res.status).toBe(503);
    expect(res.body.code).toBe('E_CHAIN_UNAVAILABLE');
  }, 15000);

  it("never reaches the chain at all for a certificate number with no DB row — DEGRADED is not conflated with NOT_FOUND", async () => {
    mockFindByCertificateNumber.mockResolvedValueOnce(undefined);

    const res = await request(app).get('/api/v1/certificates/verify/SKIT-2026-000000000031');

    expect(res.status).toBe(200);
    expect(res.body.outcome).toBe('NOT_FOUND');
  });

  it('the 503 response body never leaks the underlying connection error (no stack trace, no internal message)', async () => {
    mockFindByCertificateNumber.mockResolvedValueOnce({
      certificate_hash: 'b'.repeat(64),
      title: 'Diploma in Web Development',
      holder_name: 'Rahul Gupta',
    });

    const res = await request(app).get('/api/v1/certificates/verify/SKIT-2026-000000000032');

    expect(res.body).not.toHaveProperty('stack');
    expect(res.body).not.toHaveProperty('cause');
    expect(JSON.stringify(res.body)).not.toMatch(/ECONNREFUSED|127\.0\.0\.1/);
  }, 15000);
});

if (!deploymentAvailable) {
  describe('GET /certificates/verify/:certificateNumber — FR-VER-006 degraded state, real stack', () => {
    it.skip('TODO: needs contracts/deployments/ganache.json to exist (npm run deploy:ganache in contracts/) — only the deployment RECORD is needed, not a reachable RPC, since this suite deliberately points at an unreachable one', () => {});
  });
}
