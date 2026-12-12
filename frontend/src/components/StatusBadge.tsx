import { CircleCheck, CircleOff, Clock } from 'lucide-react';
import type { LinkStatus } from '../lib/types';

const STATUS = {
  active: { label: 'Active', Icon: CircleCheck, className: 'bg-green-50 text-green-800' },
  disabled: { label: 'Disabled', Icon: CircleOff, className: 'bg-neutral-100 text-ink-2' },
  expired: { label: 'Expired', Icon: Clock, className: 'bg-amber-50 text-amber-800' },
} as const;

/** Link status: always icon + label, never color alone. */
export function StatusBadge({ status }: { status: LinkStatus }) {
  const { label, Icon, className } = STATUS[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${className}`}
    >
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}
