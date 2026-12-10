import { CopyableValue } from './CopyableValue.jsx';
import { Button } from './Button.jsx';
import { downloadBlob } from '../lib/downloadBlob.js';

/**
 * The 'Blockchain Proof' evidence panel (Figma review). Replaces the plain
 * `<dl>` CertificateDetailPage used to render certificate hash/CID as inert
 * text — every value here is copyable, matching the Figma spec's per-value
 * copy controls.
 *
 * `txHash` is optional: the certificate-detail GET (certificateService.js's
 * getCertificateById) does not return a transaction hash for the issuance
 * itself (no blockchain_transaction row is written yet — see Jaideep's
 * transactionStatusService.js, Week 17, for exactly why), so this panel only
 * ever receives one via the session's own revoke activity, if any happened
 * this session. Showing a "Transaction hash" row with nothing real to put in
 * it would be worse than just omitting the row.
 *
 * Week 18 adds 'Download Proof Artifact (JSON)' — a client-side download of
 * exactly the values already shown above (plus the certificate number, so
 * the artifact identifies which certificate it's for on its own, without
 * needing the page it was downloaded from). Nothing here is fetched or
 * computed specially for the download; it's the same data the panel already
 * has, serialized.
 */
export function BlockchainProofPanel({ certificateNumber, certificateHash, ipfsCid, txHash }) {
  const handleDownloadProof = () => {
    const artifact = {
      certificateNumber,
      certificateHash,
      ipfsCid: ipfsCid ?? null,
      txHash: txHash ?? null,
      generatedAt: new Date().toISOString(),
    };
    downloadBlob(
      `securecred-proof-${certificateNumber}.json`,
      JSON.stringify(artifact, null, 2),
      'application/json',
    );
  };

  return (
    <div className="mt-24 flex flex-col gap-16 border-t border-edge pt-24">
      <p className="text-[13px] font-bold uppercase text-faint">Blockchain proof</p>

      <CopyableValue
        label="Certificate hash"
        value={certificateHash}
        gloss="The fingerprint anchored on-chain for this certificate."
      />

      {ipfsCid ? (
        <CopyableValue
          label="IPFS CID"
          value={ipfsCid}
          gloss="The address of the stored document, independent of any single server."
        />
      ) : (
        <div>
          <p className="text-[12px] font-bold uppercase leading-[16px] tracking-[0.4px] text-faint">IPFS CID</p>
          <p className="mt-4 text-[14px] text-faint">
            Not stored yet — this certificate has not completed the storage step.
          </p>
        </div>
      )}

      {txHash ? (
        <CopyableValue
          label="Transaction hash"
          value={txHash}
          gloss="The most recent on-chain transaction for this certificate this session."
        />
      ) : null}

      <div>
        <Button variant="secondary" onClick={handleDownloadProof}>
          Download Proof Artifact (JSON)
        </Button>
      </div>
    </div>
  );
}
