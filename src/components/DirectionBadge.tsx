import { ArrowDown, ArrowUp } from 'lucide-react';

/**
 * Incoming/outgoing indicator for the Sync Log page — arrow + label, not a
 * colored pill (matches the reference "↓ Pull" sync-type convention rather
 * than this app's usual status-badge style, since direction here is a
 * traffic-flow indicator, not a lifecycle state).
 */
export function DirectionBadge({ direction }: { direction: 'INCOMING' | 'OUTGOING' }) {
  const Icon = direction === 'INCOMING' ? ArrowDown : ArrowUp;
  return (
    <span className="inline-flex items-center gap-1 text-[13px] font-medium">
      <Icon
        className={
          direction === 'INCOMING'
            ? 'h-3.5 w-3.5 text-blue-500 dark:text-blue-400'
            : 'h-3.5 w-3.5 text-violet-500 dark:text-violet-400'
        }
        strokeWidth={2.5}
      />
      {direction === 'INCOMING' ? 'Incoming' : 'Outgoing'}
    </span>
  );
}
