/**
 * "Live" badge showing when the data was last refreshed by polling.
 */
export function LiveIndicator({ updatedAt }: { updatedAt: number }) {
  if (!updatedAt) return null;
  const time = new Date(updatedAt).toLocaleTimeString('en-US', { hour12: false });
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-2" aria-live="polite">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-green-500 opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-green-600" />
      </span>
      Live · updated {time}
    </span>
  );
}
