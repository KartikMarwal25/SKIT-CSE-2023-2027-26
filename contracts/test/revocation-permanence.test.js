// describe/it are Hardhat's injected Mocha globals — no require needed.
const { expect } = require('chai');
const { ethers } = require('hardhat');

/**
 * BR-03/FR-REV-005 security test: revocation is permanent — there is no code
 * path anywhere in SecureCredRegistry that can move a certificate back out
 * of REVOKED. This suite doesn't just assert "the contract behaves as if
 * that's true" for the paths that exist today; it also checks the ABI
 * itself for the absence of any function that could plausibly do it, so a
 * future change that quietly adds a reinstate/unrevoke function would fail
 * this suite even before any behavioural test caught it.
 */
describe('Revocation permanence (BR-03/FR-REV-005)', function () {
  let registry;
  let owner;
  let issuer;
  const certHash = ethers.keccak256(ethers.toUtf8Bytes('revocation-permanence-cert'));
  const ipfsCid = 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi';

  beforeEach(async function () {
    [owner, issuer] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory('SecureCredRegistry', owner);
    registry = await Registry.deploy();
    await registry.waitForDeployment();

    await registry.connect(owner).registerIssuer(issuer.address);
    await registry.connect(issuer).issueCertificate(certHash, ipfsCid);
    await registry.connect(issuer).revokeCertificate(certHash, 'issued in error');
  });

  it('1. the ABI exposes no function that could reinstate a revoked certificate', function () {
    const functionNames = registry.interface.fragments
      .filter((fragment) => fragment.type === 'function')
      .map((fragment) => fragment.name);

    const suspiciousNamePattern = /reinstate|unrevoke|un-revoke|restore|reactivate|undo/i;
    const suspiciousNames = functionNames.filter((name) => suspiciousNamePattern.test(name));

    expect(suspiciousNames).to.deep.equal([]);
    // Sanity check the ABI actually has functions at all, so this test can't
    // pass vacuously against an empty/broken interface.
    expect(functionNames.length).to.be.greaterThan(0);
  });

  it('2. revoking an already-revoked certificate reverts AlreadyRevoked, not a silent no-op reset', async function () {
    await expect(registry.connect(issuer).revokeCertificate(certHash, 'trying again'))
      .to.be.revertedWithCustomError(registry, 'AlreadyRevoked')
      .withArgs(certHash);
  });

  it('3. re-issuing the same hash after revocation reverts CertificateAlreadyExists — no "reinstate by re-issuing" path', async function () {
    await expect(registry.connect(issuer).issueCertificate(certHash, ipfsCid))
      .to.be.revertedWithCustomError(registry, 'CertificateAlreadyExists')
      .withArgs(certHash);

    // And the record on file is still REVOKED, not reset by the failed attempt.
    const [, , , , , status] = [null, null, null, null, null, (await registry.certificates(certHash)).status];
    expect(status).to.equal(5n); // CertificateStatus.REVOKED
  });

  it('4. REVOKED status survives the passage of time — permanence is not a time-bounded lock', async function () {
    await ethers.provider.send('evm_increaseTime', [60 * 60 * 24 * 365]); // +1 year
    await ethers.provider.send('evm_mine', []);

    const outcome = await registry.verifyCertificate(certHash);
    expect(outcome).to.equal(1n); // VerificationOutcome.REVOKED
  });

  it('5. REVOKED status survives unrelated subsequent chain activity', async function () {
    const otherHash = ethers.keccak256(ethers.toUtf8Bytes('an-unrelated-certificate'));
    await registry.connect(issuer).issueCertificate(otherHash, ipfsCid);
    await registry.connect(issuer).revokeCertificate(otherHash, 'unrelated revocation');

    const outcome = await registry.verifyCertificate(certHash);
    expect(outcome).to.equal(1n); // VerificationOutcome.REVOKED — unaffected by the unrelated activity
  });
});
