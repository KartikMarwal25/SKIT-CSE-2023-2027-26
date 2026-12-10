import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../../../db/migrations');
const SCHEMA = 'weeklywork_w18_lifecycle_e2e_test';
const MIGRATION_FILES = [
  '001_extensions_and_roles.sql',
  '002_create_institution.sql',
  '003_create_user_account.sql',
  '004_create_student.sql',
  '005_create_certificate.sql',
];

// Same reasoning as tx.repo.test.js (Week 17) and certificate.constraints.test.js
// (Week 4): a dedicated superuser connection for schema setup (pool.js's own
// least-privilege role can't CREATE SCHEMA), and DATABASE_URL is set (with a
// `-c search_path=...` startup option) BEFORE lifecycleService.js — and the
// certificate.repo.js / pool.js it imports — is ever imported, via a dynamic
// import after the env var is set.
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/securecred';

let setupClient;
let lifecycleService;

async function insertCertificate(client, { certificateNumber, certificateHash, studentId, institutionId, issuerUserId }) {
  const { rows } = await client.query(
    `INSERT INTO certificate
       (student_id, institution_id, issued_by, certificate_number, title,
        certificate_type, issue_date, certificate_hash, template_version)
     VALUES ($1, $2, $3, $4, 'B.Tech in Computer Science', 'DEGREE', CURRENT_DATE, $5, 'v1')
     RETURNING certificate_id, status`,
    [studentId, institutionId, issuerUserId, certificateNumber, certificateHash],
  );
  return rows[0];
}

async function readStatus(client, certificateId) {
  const { rows } = await client.query(`SELECT status FROM certificate WHERE certificate_id = $1`, [certificateId]);
  return rows[0].status;
}

let studentId;
let institutionId;
let issuerUserId;

beforeAll(async () => {
  setupClient = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await setupClient.connect();
  await setupClient.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await setupClient.query(`CREATE SCHEMA ${SCHEMA}`);
  await setupClient.query(`SET search_path TO ${SCHEMA}`);

  for (const file of MIGRATION_FILES) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    // eslint-disable-next-line no-await-in-loop
    await setupClient.query(sql);
  }

  const institutionRow = await setupClient.query(
    `INSERT INTO institution (institution_name, institution_code, email)
     VALUES ('SKIT', 'SKIT', 'admin@skit.ac.in') RETURNING institution_id`,
  );
  institutionId = institutionRow.rows[0].institution_id;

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
  issuerUserId = issuerRow.rows[0].user_id;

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
  studentId = studentRow.rows[0].student_id;

  const encodedOptions = encodeURIComponent(`-c search_path=${SCHEMA}`);
  process.env.DATABASE_URL = `${TEST_DATABASE_URL}?options=${encodedOptions}`;
  lifecycleService = await import('./lifecycleService.js');
});

afterAll(async () => {
  const { pool } = await import('../repositories/pool.js');
  await pool.end();
  await setupClient.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await setupClient.end();
});

describe('lifecycleService.transition() — end-to-end against a real Postgres schema (ADR-009)', () => {
  it('1. walks a certificate through PENDING_STORAGE -> PENDING_ANCHOR -> ANCHORING -> ACTIVE, verified in the DB at each step', async () => {
    const cert = await insertCertificate(setupClient, {
      certificateNumber: 'SKIT-2026-000000000018',
      certificateHash: '1'.repeat(64),
      studentId,
      institutionId,
      issuerUserId,
    });
    expect(cert.status).toBe('PENDING_STORAGE');

    await lifecycleService.transition(cert.certificate_id, 'PENDING_STORAGE', 'PENDING_ANCHOR');
    expect(await readStatus(setupClient, cert.certificate_id)).toBe('PENDING_ANCHOR');

    await lifecycleService.transition(cert.certificate_id, 'PENDING_ANCHOR', 'ANCHORING');
    expect(await readStatus(setupClient, cert.certificate_id)).toBe('ANCHORING');

    await lifecycleService.transition(cert.certificate_id, 'ANCHORING', 'ACTIVE');
    expect(await readStatus(setupClient, cert.certificate_id)).toBe('ACTIVE');
  });

  it('2. walks an ACTIVE certificate through REVOKING -> REVOKED, verified in the DB at each step', async () => {
    const cert = await insertCertificate(setupClient, {
      certificateNumber: 'SKIT-2026-000000000019',
      certificateHash: '2'.repeat(64),
      studentId,
      institutionId,
      issuerUserId,
    });
    await lifecycleService.transition(cert.certificate_id, 'PENDING_STORAGE', 'PENDING_ANCHOR');
    await lifecycleService.transition(cert.certificate_id, 'PENDING_ANCHOR', 'ANCHORING');
    await lifecycleService.transition(cert.certificate_id, 'ANCHORING', 'ACTIVE');

    await lifecycleService.transition(cert.certificate_id, 'ACTIVE', 'REVOKING');
    expect(await readStatus(setupClient, cert.certificate_id)).toBe('REVOKING');

    await lifecycleService.transition(cert.certificate_id, 'REVOKING', 'REVOKED');
    expect(await readStatus(setupClient, cert.certificate_id)).toBe('REVOKED');
  });

  it('3. rejects an illegal transition (skipping states) and leaves the DB status unchanged', async () => {
    const cert = await insertCertificate(setupClient, {
      certificateNumber: 'SKIT-2026-000000000020',
      certificateHash: '3'.repeat(64),
      studentId,
      institutionId,
      issuerUserId,
    });

    await expect(lifecycleService.transition(cert.certificate_id, 'PENDING_STORAGE', 'ACTIVE')).rejects.toMatchObject({
      code: 'E_ILLEGAL_TRANSITION',
    });
    expect(await readStatus(setupClient, cert.certificate_id)).toBe('PENDING_STORAGE');
  });

  it('4. REVOKED is terminal — a certificate already REVOKED accepts no further transitions', async () => {
    const cert = await insertCertificate(setupClient, {
      certificateNumber: 'SKIT-2026-000000000021',
      certificateHash: '4'.repeat(64),
      studentId,
      institutionId,
      issuerUserId,
    });
    await lifecycleService.transition(cert.certificate_id, 'PENDING_STORAGE', 'PENDING_ANCHOR');
    await lifecycleService.transition(cert.certificate_id, 'PENDING_ANCHOR', 'ANCHORING');
    await lifecycleService.transition(cert.certificate_id, 'ANCHORING', 'ACTIVE');
    await lifecycleService.transition(cert.certificate_id, 'ACTIVE', 'REVOKING');
    await lifecycleService.transition(cert.certificate_id, 'REVOKING', 'REVOKED');

    await expect(lifecycleService.transition(cert.certificate_id, 'REVOKED', 'ACTIVE')).rejects.toMatchObject({
      code: 'E_ILLEGAL_TRANSITION',
    });
    expect(await readStatus(setupClient, cert.certificate_id)).toBe('REVOKED');
  });

  it("5. the compare-and-set rejects a transition attempted from the wrong 'from' state, even if that state is otherwise legal", async () => {
    const cert = await insertCertificate(setupClient, {
      certificateNumber: 'SKIT-2026-000000000022',
      certificateHash: '5'.repeat(64),
      studentId,
      institutionId,
      issuerUserId,
    });
    // The cert is actually still PENDING_STORAGE — claiming it's PENDING_ANCHOR
    // is a legal edge in VALID_TRANSITIONS, but doesn't match the row's real
    // state, so the compare-and-set in certificate.repo.js's updateStatus must
    // still reject it.
    await expect(lifecycleService.transition(cert.certificate_id, 'PENDING_ANCHOR', 'ANCHORING')).rejects.toMatchObject({
      code: 'E_ILLEGAL_TRANSITION',
    });
    expect(await readStatus(setupClient, cert.certificate_id)).toBe('PENDING_STORAGE');
  });
});

describe('lifecycleService.js is the sole writer of certificate.status (ADR-009, static check)', () => {
  const SRC_DIR = path.resolve(__dirname, '..');
  const ALLOWED_FILES = new Set([
    path.join(SRC_DIR, 'services', 'lifecycleService.js'),
    path.join(SRC_DIR, 'repositories', 'certificate.repo.js'),
  ]);

  function collectJsFiles(dir) {
    let files = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files = files.concat(collectJsFiles(full));
      } else if (entry.name.endsWith('.js') && !entry.name.endsWith('.test.js')) {
        files.push(full);
      }
    }
    return files;
  }

  it('no file outside lifecycleService.js/certificate.repo.js calls updateStatus(...) or writes certificate.status directly', () => {
    const offenders = [];

    for (const file of collectJsFiles(SRC_DIR)) {
      if (ALLOWED_FILES.has(file)) continue;
      const content = fs.readFileSync(file, 'utf8');
      if (content.includes('updateStatus(') || /UPDATE\s+certificate\s+SET[\s\S]*status\s*=/i.test(content)) {
        offenders.push(path.relative(SRC_DIR, file));
      }
    }

    expect(offenders).toEqual([]);
  });

  it("sanity check: the static scan actually inspects a non-trivial number of files (can't pass vacuously)", () => {
    expect(collectJsFiles(SRC_DIR).length).toBeGreaterThan(10);
  });
});
