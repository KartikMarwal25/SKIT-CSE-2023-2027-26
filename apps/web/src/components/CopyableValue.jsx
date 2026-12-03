import { useEffect, useRef, useState } from 'react';

/**
 * A labelled mono value with a copy control. Shows "Copied" inline in place
 * of the button label for a moment — no toast/snackbar system exists
 * anywhere in this app, so the confirmation has to live in the control
 * itself. Adopted from the Figma review's evidence-panel pattern.
 */
export function CopyableValue({ label, value, gloss }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access can be denied by the browser (no permission, or a
      // non-secure context) — nothing to recover here, the value stays
      // visible and selectable as plain text either way.
    }
  };

  return (
    <div className="min-w-0">
      <p className="text-[12px] font-bold uppercase leading-[16px] tracking-[0.4px] text-faint">{label}</p>
      <div className="mt-4 flex min-w-0 items-center gap-8">
        <code className="min-w-0 flex-1 truncate rounded border border-edge bg-surface px-8 py-4 font-mono text-[14px] text-body">
          {value}
        </code>
        <button
          type="button"
          onClick={handleCopy}
          className={`min-h-[36px] shrink-0 rounded border px-8 text-[13px] font-bold transition-colors ${
            copied ? 'border-ok bg-ok-bg text-ok' : 'border-edge-ctl text-brand hover:bg-surface'
          }`}
          aria-label={`Copy ${label}`}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      {gloss ? <p className="mt-4 text-[13px] leading-[18px] text-faint">{gloss}</p> : null}
    </div>
  );
}
