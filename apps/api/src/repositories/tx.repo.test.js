import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../../../db/migrations');
const SCHEMA = 'weeklywork_w17_tx_repo_test';
const MIGRATION_FILES = [
  '001_extensions_and_roles.sql',
  '002_create_institution.sql',
  '003_create_user_account.sql',
  '004_create_student.sql',
  '005_create_certificate.sql',
  '006_create_certificate_file.sql',
  '007_create_blockchain_transaction.sql',
];

// A dedicated, elevated connection for schema setup only — same reasoning as
// certificate.constraints.test.js (Week 4): pool.js's own app-role connection
// (securecred_app) cannot CREATE SCHEMA.
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/securecred';

/**
 * Unlike certificate.constraints.test.js (which drives raw SQL through its
 * own pg.Client), this suite exercises tx.repo.js's actual exported
 * functions — so pool.js's singleton Pool has to end up pointed at the
 * throwaway schema too. That means setting DATABASE_URL (with a `-c
 * search_path=...` startup option) BEFORE tx.repo.js (and the pool.js it
 * imports) is ever imported, then doing that import dynamically after the
 * env var is set — a static top-level import would already be cached
 * against whatever DATABASE_URL was set when the test file first loaded
 * (the same class of ordering bug Week 12 hit with a stray static import
 * defeating jest.unstable_mockModule).
 */
let setupClient;
let certificateId;
let txRepo;

beforeAll(async () => {
  setupClient = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await setupClient.connect();
  await setupClient.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await setupClient.query(`CREATE SCHEMA ${SCHEMA}`);
  await setupClient.query(`SET search_path TO ${SCHEMA}`);

  for (const file of MIGRATION_FILES) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    await setupClient.query(sql);
  }

  const institutionRow = await setupClient.query(
    `INSERT INTO institution (institution_name, institution_code, email)
     VALUES ('SKIT', 'SKIT', 'admin@skit.ac.in') RETURNING institution_id`,
  );
  const institutionId = institutionRow.rows[0].institution_id;

  const institutionRoleId = (
    await setupClient.query(`SELECT role_id FROM role WHERE role_name = 'institution'`)
  ).rows[0].role_id;
  const studentRoleId = (
    await setupClient.query(`SELECT role_id FROM role WHERE role_name = 'student'`)
  ).rows[0].role_id;

  const issuerRow = await setupClient.query(
    `INSERT INTO user_account (role_id, institution_id, clerk_user_id, full_name, email)
     VALUES ($1, $2, 'clerk_test_issuer', 'Registrar', 'registrar@skit.ac.in') RETURNING user_id`,
    [institutionRoleId, institutionId],
  );

  const studentUserRow = await setupClient.query(
    `INSERT INTO user_account (role_id, clerk_user_id, full_name, email)
     VALUES ($1, 'clerk_test_student', 'Asha Verma', 'asha@example.com') RETURNING user_id`,
    [studentRoleId],
  );
  const studentRow = await setupClient.query(
    `INSERT INTO student (user_id, institution_id, enrollment_number, course)
     VALUES ($1, $2, 'SKIT2026CS001', 'CSE') RETURNING student_id`,
    [studentUserRow.rows[0].user_id, institutionId],
  );

  const certificateRow = await setupClient.query(
    `INSERT INTO certificate
       (student_id, institution_id, issued_by, certificate_number, title,
        certificate_type, issue_date, certificate_hash, template_version)
     VALUES ($1, $2, $3, 'SKIT-2026-000000000017', 'B.Tech in Computer Science',
             'DEGREE', CURRENT_DATE, $4, 'v1')
     RETURNING certificate_id`,
    [studentRow.rows[0].student_id, institutionId, issuerRow.rows[0].user_id, 'e'.repeat(64)],
  );
  certificateId = certificateRow.rows[0].certificate_id;

  const encodedOptions = encodeURIComponent(`-c search_path=${SCHEMA}`);
  process.env.DATABASE_URL = `${TEST_DATABASE_URL}?options=${encodedOptions}`;
  txRepo = await import('./tx.repo.js');
});

afterAll(async () => {
  const { pool } = await import('./pool.js');
  await pool.end();
  await setupClient.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await setupClient.end();
});

describe('tx.repo.js (db/migrations/007_create_blockchain_transaction.sql)', () => {
  it('1. insert() creates a PENDING row', async () => {
    const row = await txRepo.insert({
      certificateId,
      transactionHash: `0x${'1'.repeat(64)}`,
      transactionType: 'ISSUE',
      network: 'ganache',
      contractAddress: `0x${'2'.repeat(40)}`,
      nonce: 0,
    });

    expect(row.transaction_status).toBe('PENDING');
    expect(row.certificate_id).toBe(certificateId);
    expect(row.block_number).toBeNull();
  });

  it('2. markConfirmed() sets CONFIRMED, block_number, confirmations, and gas_used', async () => {
    const hash = `0x${'3'.repeat(64)}`;
    await txRepo.insert({
      certificateId,
      transactionHash: hash,
      transactionType: 'ISSUE',
      network: 'ganache',
      contractAddress: `0x${'2'.repeat(40)}`,
    });

    const updated = await txRepo.markConfirmed(hash, 42, 3, '89412');

    expect(updated.transaction_status).toBe('CONFIRMED');
    // block_number is BIGINT — node-postgres returns bigint columns as
    // strings by default (avoiding precision loss past JS's safe integer
    // range), the same reason gas_used (NUMERIC) below is also a string.
    expect(updated.block_number).toBe('42');
    expect(updated.confirmations).toBe(3);
    expect(updated.gas_used).toBe('89412');
  });

  it('3. markFailed() sets FAILED and records the revert reason', async () => {
    const hash = `0x${'4'.repeat(64)}`;
    await txRepo.insert({
      certificateId,
      transactionHash: hash,
      transactionType: 'REVOKE',
      network: 'ganache',
      contractAddress: `0x${'2'.repeat(40)}`,
    });

    const updated = await txRepo.markFailed(hash, 'AlreadyRevoked');

    expect(updated.transaction_status).toBe('FAILED');
    expect(updated.revert_reason).toBe('AlreadyRevoked');
  });

  it('4. findByHash() returns undefined for an unknown hash', async () => {
    const row = await txRepo.findByHash(`0x${'f'.repeat(64)}`);
    expect(row).toBeUndefined();
  });

  it('5. findLatestForCertificate() returns the most recent row of that type', async () => {
    const olderHash = `0x${'5'.repeat(64)}`;
    const newerHash = `0x${'6'.repeat(64)}`;
    await txRepo.insert({
      certificateId,
      transactionHash: olderHash,
      transactionType: 'ISSUE',
      network: 'ganache',
      contractAddress: `0x${'2'.repeat(40)}`,
    });
    await txRepo.insert({
      certificateId,
      transactionHash: newerHash,
      transactionType: 'ISSUE',
      network: 'ganache',
      contractAddress: `0x${'2'.repeat(40)}`,
    });

    const latest = await txRepo.findLatestForCertificate(certificateId, 'ISSUE');
    expect(latest.transaction_hash).toBe(newerHash);
  });

  it('6. findPendingOlderThan() only returns PENDING rows past the given age', async () => {
    const oldEnough = await txRepo.findPendingOlderThan(0);
    expect(oldEnough.length).toBeGreaterThan(0);
    expect(oldEnough.every((row) => row.transaction_status === 'PENDING')).toBe(true);

    const tooRecent = await txRepo.findPendingOlderThan(3600);
    expect(tooRecent).toEqual([]);
  });
});
