import { describe, it, expect, jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import { errorHandler } from '../middleware/error-handler.mw.js';

// tx.repo.js hits a real pool — mocked here, same reasoning as
// certificates.routes.test.js: this file has no real Postgres dependency,
// only the route's own wiring/error-mapping is under test. The real
// Postgres-backed behaviour is covered separately in tx.repo.test.js.
const mockFindByHash = jest.fn();
jest.unstable_mockModule('../repositories/tx.repo.js', () => ({
  insert: jest.fn(),
  markConfirmed: jest.fn(),
  markFailed: jest.fn(),
  findByHash: mockFindByHash,
  findLatestForCertificate: jest.fn(),
  findPendingOlderThan: jest.fn(),
}));

const { createTransactionsRouter } = await import('./transactions.routes.js');

const app = express();
app.use(express.json());
app.use('/api/v1/transactions', createTransactionsRouter());
app.use(errorHandler);

const VALID_HASH = `0x${'a'.repeat(64)}`;

describe('GET /transactions/:transactionHash', () => {
  it('returns 400 for a malformed hash', async () => {
    const res = await request(app).get('/api/v1/transactions/not-a-hash');

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('E_VALIDATION');
    expect(mockFindByHash).not.toHaveBeenCalled();
  });

  it('returns 404 when no transaction is tracked with that hash', async () => {
    mockFindByHash.mockResolvedValueOnce(undefined);

    const res = await request(app).get(`/api/v1/transactions/${VALID_HASH}`);

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('E_NOT_FOUND');
  });

  it('returns 200 with the tracked status, mapped to camelCase', async () => {
    mockFindByHash.mockResolvedValueOnce({
      transaction_hash: VALID_HASH,
      transaction_type: 'ISSUE',
      transaction_status: 'CONFIRMED',
      block_number: 42,
      confirmations: 6,
      revert_reason: null,
    });

    const res = await request(app).get(`/api/v1/transactions/${VALID_HASH}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      transactionHash: VALID_HASH,
      transactionType: 'ISSUE',
      status: 'CONFIRMED',
      blockNumber: 42,
      confirmations: 6,
      revertReason: null,
    });
  });
});
