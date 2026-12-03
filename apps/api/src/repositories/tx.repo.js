/**
 * Raw, parameterized SQL for the `blockchain_transaction` table
 * (db/migrations/007_create_blockchain_transaction.sql, copied since Week 2).
 * This file (and the rest of repositories/) is the only place permitted to
 * import 'pg' (rule D3 — docs/architecture/layers.md).
 */
import { pool } from './pool.js';

const COLUMNS = `
  transaction_id, certificate_id, transaction_hash, transaction_type, network,
  contract_address, transaction_status, block_number, confirmations, gas_used,
  revert_reason, nonce, timestamp
`;

/**
 * Inserts a new PENDING transaction record.
 *
 * @param {object} data
 * @param {string} data.certificateId
 * @param {string} data.transactionHash
 * @param {string} data.transactionType - TRANSACTION_TYPE.ISSUE | .REVOKE
 * @param {string} data.network
 * @param {string} data.contractAddress
 * @param {number} [data.nonce]
 * @returns {Promise<object>} The inserted row.
 */
export async function insert(data) {
  const { rows } = await pool.query(
    `INSERT INTO blockchain_transaction (
       certificate_id, transaction_hash, transaction_type, network,
       contract_address, transaction_status, nonce
     ) VALUES ($1,$2,$3,$4,$5,'PENDING',$6)
     RETURNING ${COLUMNS}`,
    [data.certificateId, data.transactionHash, data.transactionType, data.network, data.contractAddress, data.nonce ?? null],
  );
  return rows[0];
}

/**
 * Marks a transaction CONFIRMED with its receipt details.
 *
 * @param {string} transactionHash
 * @param {number} blockNumber
 * @param {number} confirmations
 * @param {string|number} [gasUsed]
 * @returns {Promise<object|undefined>} The updated row, or undefined if no row has that hash.
 */
export async function markConfirmed(transactionHash, blockNumber, confirmations, gasUsed) {
  const { rows } = await pool.query(
    `UPDATE blockchain_transaction
     SET transaction_status = 'CONFIRMED', block_number = $2, confirmations = $3, gas_used = $4
     WHERE transaction_hash = $1
     RETURNING ${COLUMNS}`,
    [transactionHash, blockNumber, confirmations, gasUsed ?? null],
  );
  return rows[0];
}

/**
 * Marks a transaction FAILED with a revert reason.
 *
 * @param {string} transactionHash
 * @param {string} revertReason
 * @returns {Promise<object|undefined>} The updated row, or undefined if no row has that hash.
 */
export async function markFailed(transactionHash, revertReason) {
  const { rows } = await pool.query(
    `UPDATE blockchain_transaction
     SET transaction_status = 'FAILED', revert_reason = $2
     WHERE transaction_hash = $1
     RETURNING ${COLUMNS}`,
    [transactionHash, revertReason],
  );
  return rows[0];
}

/**
 * @param {string} transactionHash
 * @returns {Promise<object|undefined>}
 */
export async function findByHash(transactionHash) {
  const { rows } = await pool.query(
    `SELECT ${COLUMNS} FROM blockchain_transaction WHERE transaction_hash = $1`,
    [transactionHash],
  );
  return rows[0];
}

/**
 * @param {string} certificateId
 * @param {string} transactionType - TRANSACTION_TYPE.ISSUE | .REVOKE
 * @returns {Promise<object|undefined>} The most recent transaction of that type for the certificate.
 */
export async function findLatestForCertificate(certificateId, transactionType) {
  const { rows } = await pool.query(
    `SELECT ${COLUMNS} FROM blockchain_transaction
     WHERE certificate_id = $1 AND transaction_type = $2
     ORDER BY timestamp DESC LIMIT 1`,
    [certificateId, transactionType],
  );
  return rows[0];
}

/**
 * @param {number} seconds
 * @returns {Promise<object[]>} PENDING transactions older than `seconds` — the query the future
 *   reconciliation sweep (docs/architecture/reconciliation-sweep-spec.md) would use.
 */
export async function findPendingOlderThan(seconds) {
  const { rows } = await pool.query(
    `SELECT ${COLUMNS} FROM blockchain_transaction
     WHERE transaction_status = 'PENDING' AND timestamp < now() - ($1 || ' seconds')::interval
     ORDER BY timestamp ASC`,
    [seconds],
  );
  return rows;
}
