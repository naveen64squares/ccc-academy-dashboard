import { cn } from '../lib/format';

interface BrandMarkProps {
  compact?: boolean;
  dark?: boolean;
  className?: string;
}

export function BrandMark({ compact = false, dark = true, className }: BrandMarkProps) {
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-navy-800 to-navy-950 ring-1 ring-gold-500/40 shadow-md">
        <svg viewBox="0 0 40 40" className="h-6 w-6" fill="none" aria-hidden="true">
          <path
            d="M11 32h18v3H11v-3zm2.5-3.5l1.8-9.5h9.4l1.8 9.5h-13zm3.5-12c-2.5-.8-4-3.3-3.2-6.5.8-2.4 3.1-4 5.8-4 1.6 0 3.2.6 4.2 1.8l3.2 2.2-2.2 3.3-2.8-1.2V16.5H17z"
            fill="#e7af30"
          />
          <circle cx="21.5" cy="9.8" r="1.15" fill="#0b1220" />
        </svg>
      </div>
      {!compact && (
        <div className="min-w-0">
          <div
            className={cn(
              'font-display text-lg font-bold leading-tight tracking-wide truncate',
              dark ? 'text-white' : 'text-navy-900',
            )}
          >
            Coimbatore Chess
          </div>
          <div
            className={cn(
              'text-[10px] font-semibold uppercase tracking-[0.2em]',
              dark ? 'text-gold-400' : 'text-gold-600',
            )}
          >
            Centre Academy
          </div>
        </div>
      )}
    </div>
  );
}
