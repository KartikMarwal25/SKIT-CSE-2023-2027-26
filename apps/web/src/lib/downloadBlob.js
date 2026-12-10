/**
 * Triggers a client-side file download of in-memory content — no server
 * round trip. Used for 'Download Proof Artifact (JSON)' on
 * BlockchainProofPanel.jsx, and written generically enough (filename,
 * content, mimeType) to cover any future client-generated download too.
 *
 * @param {string} filename
 * @param {string} content
 * @param {string} mimeType
 */
export function downloadBlob(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
}
