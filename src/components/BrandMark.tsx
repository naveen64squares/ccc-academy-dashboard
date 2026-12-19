import { cn } from '../lib/format';

interface BrandMarkProps {
  compact?: boolean;
  dark?: boolean;
  className?: string;
}

export function BrandMark({ compact = false, dark = true, className }: BrandMarkProps) {
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div
        className={cn(
          'inline-flex items-center justify-center rounded-xl transition-all',
          dark
            ? 'bg-white px-3 py-2 shadow-sm ring-1 ring-white/20'
            : 'bg-white/80 px-2 py-1.5 ring-1 ring-slate-200/80',
          compact ? 'max-w-[96px]' : 'w-full max-w-[208px]',
        )}
      >
        <img
          src="/ccc-logo.png"
          alt="Coimbatore Chess Centre"
          className={cn(
            'w-full object-contain select-none',
            compact ? 'h-8' : 'h-12',
          )}
        />
      </div>
    </div>
  );
}
