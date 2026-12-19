import { cn } from '../lib/format';

type BadgeTone = 'slate' | 'gold' | 'green' | 'amber' | 'red' | 'blue' | 'indigo' | 'teal';

const TONE_STYLES: Record<BadgeTone, string> = {
  slate: 'bg-slate-100 text-slate-700 ring-slate-200',
  gold: 'bg-gold-50 text-gold-800 ring-gold-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-rose-50 text-rose-700 ring-rose-200',
  blue: 'bg-sky-50 text-sky-700 ring-sky-200',
  indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  teal: 'bg-teal-50 text-teal-700 ring-teal-200',
};

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
}

export function StatusBadge({ label, tone = 'slate', dot = false, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap',
        TONE_STYLES[tone],
        className,
      )}
    >
      {dot && (
        <span
          className={cn(
            'h-1.5 w-1.5 rounded-full',
            tone === 'green' && 'bg-emerald-500',
            tone === 'amber' && 'bg-amber-500',
            tone === 'red' && 'bg-rose-500',
            tone === 'blue' && 'bg-sky-500',
            tone === 'gold' && 'bg-gold-500',
            tone === 'indigo' && 'bg-indigo-500',
            tone === 'teal' && 'bg-teal-500',
            tone === 'slate' && 'bg-slate-500',
          )}
        />
      )}
      {label}
    </span>
  );
}
