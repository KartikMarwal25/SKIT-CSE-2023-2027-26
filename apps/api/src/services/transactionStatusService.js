/**
 * L3 service layer over tx.repo.js. Routes (L1) call this, not the
 * repository (L5) directly — the ports-and-adapters boundary from
 * docs/architecture/layers.md.
 *
 * Scoped narrowly to a status lookup by transaction hash — the value the
 * client already receives back from POST /certificates (see
 * issuanceService.js's returned `txHash`, shown in IssuePage.jsx's
 * transaction-status panel since Week 14) and from a revoke response. There
 * is nothing this endpoint can currently find: issuanceService.js (Week 14)
 * explicitly does not persist a blockchain_transaction row yet (it doesn't
 * persist a certificate row at all — see that file's own header comment),
 * and revokeCertificateByNumber (certificateService.js) doesn't either. This
 * week's task, read literally, is "implement transaction-status tracking
 * with an endpoint to query it" — the tracking (the table, the repository,
 * this lookup) is what's built and verified. Wiring an `insert()` call into
 * the issuance/revocation paths is the same DB-persistence piece already
 * flagged as missing in issuanceService.js, not new scope this file invents.
 */
import { findByHash } from '../repositories/tx.repo.js';
import { AppError } from '../lib/errors.js';

/**
 * @param {string} transactionHash
 * @returns {Promise<{transactionHash: string, transactionType: string, status: string, blockNumber: string|null, confirmations: number, revertReason: string|null}>}
 *   `blockNumber` is a string, not a number — it comes straight through from
 *   the BIGINT column, and node-postgres returns bigint columns as strings
 *   by default to avoid precision loss past JS's safe integer range.
 * @throws {AppError} E_NOT_FOUND if no transaction is tracked with that hash.
 */
export async function getTransactionStatus(transactionHash) {
  const tx = await findByHash(transactionHash);
  if (!tx) {
    throw new AppError('E_NOT_FOUND', 'No transaction is tracked with that hash.');
  }

  return {
    transactionHash: tx.transaction_hash,
    transactionType: tx.transaction_type,
    status: tx.transaction_status,
    blockNumber: tx.block_number,
    confirmations: tx.confirmations,
    revertReason: tx.revert_reason,
  };
}
