import { CopyableValue } from './CopyableValue.jsx';

/**
 * The 'Blockchain Proof' evidence panel (Figma review). Replaces the plain
 * `<dl>` CertificateDetailPage used to render certificate hash/CID as inert
 * text — every value here is copyable, matching the Figma spec's per-value
 * copy controls.
 *
 * `txHash` is optional: the certificate-detail GET (certificateService.js's
 * getCertificateById) does not return a transaction hash for the issuance
 * itself (no blockchain_transaction row is written yet — see Jaideep's
 * transactionStatusService.js this week for exactly why), so this panel only
 * ever receives one via the session's own revoke activity, if any happened
 * this session. Showing a "Transaction hash" row with nothing real to put in
 * it would be worse than just omitting the row.
 */
export function BlockchainProofPanel({ certificateHash, ipfsCid, txHash }) {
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
    </div>
  );
}
