import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from './ui';

/**
 * Copies `value` to the clipboard and confirms with a check mark for 1.5 s.
 */
export function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
  };

  return (
    <Button variant="ghost" size="sm" onClick={copy} aria-label={`${label} ${value}`} title={label}>
      {copied ? (
        <Check className="size-4 text-green-700" aria-hidden />
      ) : (
        <Copy className="size-4" aria-hidden />
      )}
      <span className="sr-only">{copied ? 'Copied' : label}</span>
    </Button>
  );
}
