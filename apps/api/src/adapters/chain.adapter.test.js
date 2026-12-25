import { describe, it, expect, jest } from '@jest/globals';

/**
 * Integration pass against Kartik's contract stubs — mocked, not a real
 * network call. Confirms this adapter calls the contract methods on an
 * ethers.Contract instance built from the exact address/ABI shape Kartik's
 * deploy script writes to contracts/deployments/<network>.json, with the
 * arguments in the order the real contract expects.
 */
const mockIssueCertificate = jest.fn().mockResolvedValue({ hash: '0xabc123' });
const mockVerifyCertificate = jest.fn();
const mockRevokeCertificate = jest.fn();
const mockParseError = jest.fn().mockReturnValue(null);
const MockContract = jest.fn().mockImplementation(() => ({
  issueCertificate: mockIssueCertificate,
  verifyCertificate: mockVerifyCertificate,
  revokeCertificate: mockRevokeCertificate,
  interface: { parseError: mockParseError },
}));

jest.unstable_mockModule('ethers', () => ({
  ethers: { Contract: MockContract },
}));

jest.unstable_mockModule('node:fs', () => ({
  default: {
    existsSync: jest.fn().mockReturnValue(true),
    readFileSync: jest.fn().mockReturnValue(
      JSON.stringify({ address: '0xDeployedAddress', abi: [{ type: 'function', name: 'issueCertificate' }] }),
    ),
  },
}));

const { createChainAdapter } = await import('./chain.adapter.js');

describe('chain.adapter — issueCertificate (mocked)', () => {
  it('builds the contract from the deployment record and calls issueCertificate with the given args', async () => {
    const signer = {};
    const adapter = createChainAdapter({ network: 'ganache', signer });

    const result = await adapter.issueCertificate('0x' + 'a'.repeat(64), 'bafybeigdyrztest');

    expect(MockContract).toHaveBeenCalledWith('0xDeployedAddress', expect.any(Array), signer);
    expect(mockIssueCertificate).toHaveBeenCalledWith('0x' + 'a'.repeat(64), 'bafybeigdyrztest');
    expect(result).toEqual({ txHash: '0xabc123' });
  });

  it('reuses the same contract instance across calls (lazy, cached resolution)', async () => {
    MockContract.mockClear();
    const adapter = createChainAdapter({ network: 'ganache', signer: {} });

    await adapter.issueCertificate('0x' + 'b'.repeat(64), 'cid-1');
    await adapter.issueCertificate('0x' + 'c'.repeat(64), 'cid-2');

    expect(MockContract).toHaveBeenCalledTimes(1);
  });
});

describe('chain.adapter — verifyCertificate (mocked, FR-VER-006 timeout handling)', () => {
  it('maps the raw enum index to the outcome name', async () => {
    mockVerifyCertificate.mockResolvedValueOnce(0n); // VERIFIED
    const adapter = createChainAdapter({ network: 'ganache', signer: {} });

    const outcome = await adapter.verifyCertificate('0x' + 'd'.repeat(64));

    expect(outcome).toBe('VERIFIED');
  });

  it('throws E_CHAIN_UNAVAILABLE when the RPC call itself rejects', async () => {
    mockVerifyCertificate.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const adapter = createChainAdapter({ network: 'ganache', signer: {} });

    await expect(adapter.verifyCertificate('0x' + 'e'.repeat(64))).rejects.toMatchObject({
      code: 'E_CHAIN_UNAVAILABLE',
    });
  });

  it('throws E_CHAIN_UNAVAILABLE when the RPC call never resolves within the timeout', async () => {
    jest.useFakeTimers();
    mockVerifyCertificate.mockReturnValueOnce(new Promise(() => {})); // never resolves
    const adapter = createChainAdapter({ network: 'ganache', signer: {} });

    const pending = adapter.verifyCertificate('0x' + 'f'.repeat(64));
    const assertion = expect(pending).rejects.toMatchObject({ code: 'E_CHAIN_UNAVAILABLE' });

    await jest.advanceTimersByTimeAsync(8001);
    await assertion;
    jest.useRealTimers();
  });
});

describe('chain.adapter — revokeCertificate (mocked, same timeout handling as verify)', () => {
  it('succeeds normally when the chain responds in time', async () => {
    mockRevokeCertificate.mockResolvedValueOnce({ hash: '0xrevoketx' });
    const adapter = createChainAdapter({ network: 'ganache', signer: {} });

    const result = await adapter.revokeCertificate('0x' + '1'.repeat(64), 'issued in error');

    expect(result).toEqual({ txHash: '0xrevoketx' });
  });

  it('throws E_CHAIN_UNAVAILABLE when the submission itself never resolves within the timeout', async () => {
    jest.useFakeTimers();
    mockRevokeCertificate.mockReturnValueOnce(new Promise(() => {})); // never resolves
    const adapter = createChainAdapter({ network: 'ganache', signer: {} });

    const pending = adapter.revokeCertificate('0x' + '2'.repeat(64), 'reason');
    const assertion = expect(pending).rejects.toMatchObject({ code: 'E_CHAIN_UNAVAILABLE' });

    await jest.advanceTimersByTimeAsync(8001);
    await assertion;
    jest.useRealTimers();
  });

  it('still maps a genuine contract revert to its own error, not E_CHAIN_UNAVAILABLE', async () => {
    mockParseError.mockReturnValueOnce({ name: 'AlreadyRevoked' });
    mockRevokeCertificate.mockRejectedValueOnce({ data: '0xdeadbeef', message: 'execution reverted' });
    const adapter = createChainAdapter({ network: 'ganache', signer: {} });

    await expect(adapter.revokeCertificate('0x' + '3'.repeat(64), 'reason')).rejects.toMatchObject({
      code: 'E_ALREADY_REVOKED',
    });
  });
});

describe('chain.adapter — waitForConfirmations (mocked, DP-11 confirmation depth)', () => {
  it('waits for 1 confirmation on ganache', async () => {
    const mockWaitForTransaction = jest.fn().mockResolvedValueOnce({ blockNumber: 100 });
    const adapter = createChainAdapter({ network: 'ganache', signer: { provider: { waitForTransaction: mockWaitForTransaction } } });

    const result = await adapter.waitForConfirmations('0xsometx');

    expect(mockWaitForTransaction).toHaveBeenCalledWith('0xsometx', 1, 120_000);
    expect(result).toEqual({ blockNumber: 100, confirmations: 1 });
  });

  it('waits for 5 confirmations on amoy', async () => {
    const mockWaitForTransaction = jest.fn().mockResolvedValueOnce({ blockNumber: 200 });
    const adapter = createChainAdapter({ network: 'amoy', signer: { provider: { waitForTransaction: mockWaitForTransaction } } });

    const result = await adapter.waitForConfirmations('0xsometx');

    expect(mockWaitForTransaction).toHaveBeenCalledWith('0xsometx', 5, 120_000);
    expect(result).toEqual({ blockNumber: 200, confirmations: 5 });
  });

  it('waits for 30 confirmations on mainnet', async () => {
    const mockWaitForTransaction = jest.fn().mockResolvedValueOnce({ blockNumber: 300 });
    const adapter = createChainAdapter({ network: 'mainnet', signer: { provider: { waitForTransaction: mockWaitForTransaction } } });

    const result = await adapter.waitForConfirmations('0xsometx');

    expect(mockWaitForTransaction).toHaveBeenCalledWith('0xsometx', 30, 120_000);
    expect(result).toEqual({ blockNumber: 300, confirmations: 30 });
  });

  it('falls back to 1 confirmation for an unrecognized network', async () => {
    const mockWaitForTransaction = jest.fn().mockResolvedValueOnce({ blockNumber: 1 });
    const adapter = createChainAdapter({ network: 'some-future-testnet', signer: { provider: { waitForTransaction: mockWaitForTransaction } } });

    await adapter.waitForConfirmations('0xsometx');

    expect(mockWaitForTransaction).toHaveBeenCalledWith('0xsometx', 1, 120_000);
  });

  it('throws E_CHAIN_UNAVAILABLE when ethers REJECTS with a timeout error — the real, verified behavior', async () => {
    // Week 18's version of this test mocked `waitForTransaction` RESOLVING to
    // null on timeout, following ethers' own docs. Week 20 found — by
    // actually running this against a real local Ganache instance, not just
    // the mock — that ethers v6.17's real behavior on timeout is to REJECT
    // with a TIMEOUT-coded error, not resolve null. That mismatch meant the
    // real code's `if (!receipt)` branch was dead: a real timeout threw an
    // unwrapped ethers error straight past waitForConfirmations(), not a
    // clean E_CHAIN_UNAVAILABLE. This test replaces the wrong mock with one
    // that matches what ethers actually does.
    const timeoutError = Object.assign(new Error('timeout'), { code: 'TIMEOUT', shortMessage: 'timeout' });
    const mockWaitForTransaction = jest.fn().mockRejectedValueOnce(timeoutError);
    const adapter = createChainAdapter({ network: 'amoy', signer: { provider: { waitForTransaction: mockWaitForTransaction } } });

    await expect(adapter.waitForConfirmations('0xsometx')).rejects.toMatchObject({
      code: 'E_CHAIN_UNAVAILABLE',
    });
  });

  it('throws E_CHAIN_UNAVAILABLE when ethers resolves null — kept as a defensive fallback, even though this is not the behavior actually observed', async () => {
    const mockWaitForTransaction = jest.fn().mockResolvedValueOnce(null);
    const adapter = createChainAdapter({ network: 'amoy', signer: { provider: { waitForTransaction: mockWaitForTransaction } } });

    await expect(adapter.waitForConfirmations('0xsometx')).rejects.toMatchObject({
      code: 'E_CHAIN_UNAVAILABLE',
    });
  });
});
