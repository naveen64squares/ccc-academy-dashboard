import { cn } from '../lib/format';

interface BrandMarkProps {
  compact?: boolean;
  dark?: boolean;
  className?: string;
}

export function BrandMark({ compact = false, dark = true, className }: BrandMarkProps) {
  return (
    <div className={cn('flex items-center', className)}>
      <img
        src="/ccc-logo.png"
        alt="Coimbatore Chess Centre"
        className={cn(
          'w-auto object-contain select-none',
          dark && 'brightness-0 invert',
          compact ? 'h-9' : 'h-12 max-w-[210px]',
        )}
      />
    </div>
  );
}
