/** Crockford Base32 — excludes the visually-ambiguous I, L, O, U. */
export const CROCKFORD_BASE32_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** The two account roles this system has. */
export const ROLE = Object.freeze({
  INSTITUTION: 'institution',
  STUDENT: 'student',
});

/** `blockchain_transaction.transaction_type` (db/migrations/007). */
export const TRANSACTION_TYPE = Object.freeze({
  ISSUE: 'ISSUE',
  REVOKE: 'REVOKE',
});

/**
 * `blockchain_transaction.transaction_status` (db/migrations/007). PENDING on
 * insert; the worker (once built, see docs/architecture/
 * worker-event-listener-spec.md / reconciliation-sweep-spec.md) is what would
 * move a row to CONFIRMED or FAILED as the chain call resolves.
 */
export const TRANSACTION_STATUS = Object.freeze({
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  FAILED: 'FAILED',
});

/**
 * The system exception catalogue (SRS EX-01…EX-14) — only the codes actually
 * reachable by what's built so far. More get added as the features that can
 * throw them exist; inventing the full SRS list ahead of the code that
 * throws each one would just be dead entries nobody can verify yet.
 */
export const ERROR_CODE = Object.freeze({
  E_VALIDATION: 'E_VALIDATION',
  E_NOT_FOUND: 'E_NOT_FOUND',
  E_DUPLICATE_CERTIFICATE: 'E_DUPLICATE_CERTIFICATE',
  E_ALREADY_REVOKED: 'E_ALREADY_REVOKED',
  E_ILLEGAL_TRANSITION: 'E_ILLEGAL_TRANSITION',
  E_NOT_IMPLEMENTED: 'E_NOT_IMPLEMENTED',
  E_UNAUTHENTICATED: 'E_UNAUTHENTICATED',
  E_FORBIDDEN: 'E_FORBIDDEN',
  E_RATE_LIMITED: 'E_RATE_LIMITED',
  E_PINATA_FAILED: 'E_PINATA_FAILED',
  E_IPFS_UNAVAILABLE: 'E_IPFS_UNAVAILABLE',
  E_CHAIN_UNAVAILABLE: 'E_CHAIN_UNAVAILABLE',
  E_INTERNAL: 'E_INTERNAL',
});

/** HTTP status each error code maps to. */
export const ERROR_STATUS = Object.freeze({
  [ERROR_CODE.E_VALIDATION]: 400,
  [ERROR_CODE.E_UNAUTHENTICATED]: 401,
  [ERROR_CODE.E_FORBIDDEN]: 403,
  [ERROR_CODE.E_NOT_FOUND]: 404,
  [ERROR_CODE.E_DUPLICATE_CERTIFICATE]: 409,
  [ERROR_CODE.E_ALREADY_REVOKED]: 409,
  [ERROR_CODE.E_ILLEGAL_TRANSITION]: 409,
  [ERROR_CODE.E_RATE_LIMITED]: 429,
  [ERROR_CODE.E_NOT_IMPLEMENTED]: 501,
  [ERROR_CODE.E_PINATA_FAILED]: 500,
  [ERROR_CODE.E_IPFS_UNAVAILABLE]: 503,
  [ERROR_CODE.E_CHAIN_UNAVAILABLE]: 503,
  [ERROR_CODE.E_INTERNAL]: 500,
});
