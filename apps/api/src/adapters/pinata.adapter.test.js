import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

// Mocks the Pinata SDK entirely — no real upload happens in this test.
const mockUploadFile = jest.fn();
jest.unstable_mockModule('pinata', () => ({
  PinataSDK: jest.fn().mockImplementation(() => ({
    upload: { public: { file: mockUploadFile } },
  })),
}));

const { createPinataAdapter } = await import('./pinata.adapter.js');

const BASE_CONFIG = {
  pinataJwt: 'fake-jwt',
  pinataGateway: 'example-gateway.mypinata.cloud',
  ipfsGatewayTimeoutMs: 5000,
};

describe('pinata.adapter — pin() (mocked SDK)', () => {
  it('returns the CID from a successful upload', async () => {
    mockUploadFile.mockResolvedValueOnce({ cid: 'bafybeigdyrztest1234567890' });
    const adapter = createPinataAdapter({ config: { ...BASE_CONFIG, ipfsGateways: [] } });

    const result = await adapter.pin(Buffer.from('pdf-bytes'), 'SKIT-2026-000000000001.pdf');

    expect(result).toEqual({ cid: 'bafybeigdyrztest1234567890' });
  });

  it('wraps a failed upload in E_PINATA_FAILED', async () => {
    mockUploadFile.mockRejectedValueOnce(new Error('network error'));
    const adapter = createPinataAdapter({ config: { ...BASE_CONFIG, ipfsGateways: [] } });

    await expect(adapter.pin(Buffer.from('x'), 'x.pdf')).rejects.toMatchObject({ code: 'E_PINATA_FAILED' });
  });
});

describe('pinata.adapter — fetchByCid() gateway failover (DP-03, mocked fetch)', () => {
  const GATEWAYS = [
    'https://example-gateway.mypinata.cloud/ipfs',
    'https://ipfs.io/ipfs',
    'https://cloudflare-ipfs.com/ipfs',
  ];

  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterEach(() => {
    delete global.fetch;
  });

  it('returns the file from the first gateway when it succeeds', async () => {
    global.fetch.mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new TextEncoder().encode('file-bytes').buffer });
    const adapter = createPinataAdapter({ config: { ...BASE_CONFIG, ipfsGateways: GATEWAYS } });

    const result = await adapter.fetchByCid('bafybeigdyrztest');

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledWith(`${GATEWAYS[0]}/bafybeigdyrztest`, expect.any(Object));
    expect(Buffer.from(result).toString()).toBe('file-bytes');
  });

  it('falls through to the second gateway when the first fails, in order', async () => {
    global.fetch
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new TextEncoder().encode('from-ipfs-io').buffer });
    const adapter = createPinataAdapter({ config: { ...BASE_CONFIG, ipfsGateways: GATEWAYS } });

    const result = await adapter.fetchByCid('bafybeigdyrztest');

    expect(global.fetch).toHaveBeenNthCalledWith(1, `${GATEWAYS[0]}/bafybeigdyrztest`, expect.any(Object));
    expect(global.fetch).toHaveBeenNthCalledWith(2, `${GATEWAYS[1]}/bafybeigdyrztest`, expect.any(Object));
    expect(Buffer.from(result).toString()).toBe('from-ipfs-io');
  });

  it('falls through to the third gateway when the first two return non-ok responses', async () => {
    global.fetch
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new TextEncoder().encode('from-cloudflare').buffer });
    const adapter = createPinataAdapter({ config: { ...BASE_CONFIG, ipfsGateways: GATEWAYS } });

    const result = await adapter.fetchByCid('bafybeigdyrztest');

    expect(global.fetch).toHaveBeenCalledTimes(3);
    expect(global.fetch).toHaveBeenNthCalledWith(3, `${GATEWAYS[2]}/bafybeigdyrztest`, expect.any(Object));
    expect(Buffer.from(result).toString()).toBe('from-cloudflare');
  });

  it('throws E_IPFS_UNAVAILABLE when every gateway fails', async () => {
    global.fetch.mockResolvedValue({ ok: false });
    const adapter = createPinataAdapter({ config: { ...BASE_CONFIG, ipfsGateways: GATEWAYS } });

    await expect(adapter.fetchByCid('bafybeigdyrztest')).rejects.toMatchObject({ code: 'E_IPFS_UNAVAILABLE' });
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });

  it('keeps the failover order correct across 50 concurrent lookups (simulated load)', async () => {
    // Every call: gateway 1 fails, gateway 2 succeeds. Fired concurrently
    // (not awaited one at a time) to prove the per-call gateway loop
    // doesn't share state across in-flight calls — each fetchByCid() call
    // gets its own local loop variable, so nothing here can cross-contaminate.
    global.fetch.mockImplementation((url) => {
      if (url.startsWith(GATEWAYS[0])) return Promise.reject(new Error('gateway 1 down'));
      if (url.startsWith(GATEWAYS[1])) {
        return Promise.resolve({ ok: true, arrayBuffer: async () => new TextEncoder().encode('ok').buffer });
      }
      return Promise.resolve({ ok: false });
    });
    const adapter = createPinataAdapter({ config: { ...BASE_CONFIG, ipfsGateways: GATEWAYS } });

    const results = await Promise.all(
      Array.from({ length: 50 }, (_, i) => adapter.fetchByCid(`cid-${i}`)),
    );

    expect(results).toHaveLength(50);
    expect(results.every((r) => Buffer.from(r).toString() === 'ok')).toBe(true);
    // 50 calls x 2 gateways attempted each (1 fails, 2 succeeds) = 100 fetches.
    expect(global.fetch).toHaveBeenCalledTimes(100);
  });
});

/**
 * Week 18: a "simulated gateway outage" specifically as a HANG, not an
 * immediate rejection or non-ok response (both already covered above since
 * Week 11). A gateway that is down in the way that actually motivates DP-03's
 * per-gateway timeout — not responding at all — never rejects and never
 * resolves on its own; the only thing that ends the wait is the adapter's own
 * AbortController firing after ipfsGatewayTimeoutMs. These tests use fake
 * timers to prove that mechanism itself actually works, rather than
 * simulating its outcome the way the tests above stand in for it.
 */
describe('pinata.adapter — fetchByCid() under a simulated gateway outage (hung, not rejected)', () => {
  const GATEWAYS = [
    'https://example-gateway.mypinata.cloud/ipfs',
    'https://ipfs.io/ipfs',
    'https://cloudflare-ipfs.com/ipfs',
  ];
  const TIMEOUT_MS = 5000;

  /** A fetch mock that never settles on its own — only rejects if its AbortSignal fires. */
  function hungFetch() {
    return (url, { signal }) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => {
          const err = new Error('This operation was aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
  }

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    delete global.fetch;
    jest.useRealTimers();
  });

  it('a gateway that never responds is aborted after ipfsGatewayTimeoutMs, and the next gateway is tried', async () => {
    global.fetch = jest.fn((url, opts) => {
      if (url.startsWith(GATEWAYS[0])) return hungFetch()(url, opts);
      return Promise.resolve({ ok: true, arrayBuffer: async () => new TextEncoder().encode('from-second-gateway').buffer });
    });
    const adapter = createPinataAdapter({ config: { ...BASE_CONFIG, ipfsGateways: GATEWAYS, ipfsGatewayTimeoutMs: TIMEOUT_MS } });

    const pending = adapter.fetchByCid('bafybeigdyrztest');
    await jest.advanceTimersByTimeAsync(TIMEOUT_MS + 1);
    const result = await pending;

    expect(Buffer.from(result).toString()).toBe('from-second-gateway');
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('every gateway hanging past its timeout eventually throws E_IPFS_UNAVAILABLE, having tried all three', async () => {
    global.fetch = jest.fn(hungFetch());
    const adapter = createPinataAdapter({ config: { ...BASE_CONFIG, ipfsGateways: GATEWAYS, ipfsGatewayTimeoutMs: TIMEOUT_MS } });

    const pending = adapter.fetchByCid('bafybeigdyrztest');
    const assertion = expect(pending).rejects.toMatchObject({ code: 'E_IPFS_UNAVAILABLE' });

    await jest.advanceTimersByTimeAsync((TIMEOUT_MS + 1) * GATEWAYS.length);
    await assertion;

    expect(global.fetch).toHaveBeenCalledTimes(3);
  });

  it('the abort signal actually passed to fetch is a real AbortSignal, not just any options object', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new TextEncoder().encode('ok').buffer });
    const adapter = createPinataAdapter({ config: { ...BASE_CONFIG, ipfsGateways: GATEWAYS, ipfsGatewayTimeoutMs: TIMEOUT_MS } });

    await adapter.fetchByCid('bafybeigdyrztest');

    const [, options] = global.fetch.mock.calls[0];
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(options.signal.aborted).toBe(false);
  });
});
