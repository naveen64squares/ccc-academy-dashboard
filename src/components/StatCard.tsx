import type { LucideIcon } from 'lucide-react';
import { cn } from '../lib/format';

interface StatCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  trend?: string;
  trendPositive?: boolean;
  icon: LucideIcon;
  accent?: 'navy' | 'gold' | 'green' | 'amber' | 'rose' | 'blue';
}

const ACCENT_MAP = {
  navy: 'bg-navy-900 text-gold-400',
  gold: 'bg-gold-100 text-gold-700',
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
  rose: 'bg-rose-50 text-rose-700',
  blue: 'bg-sky-50 text-sky-700',
};

export function StatCard({
  label,
  value,
  subtext,
  trend,
  trendPositive = true,
  icon: Icon,
  accent = 'navy',
}: StatCardProps) {
  return (
    <div className="card p-5 transition-shadow hover:shadow-card-hover">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-navy-900">{value}</p>
        </div>
        <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', ACCENT_MAP[accent])}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
      {(subtext || trend) && (
        <div className="mt-3 flex items-center gap-2 text-xs">
          {trend && (
            <span
              className={cn(
                'font-semibold',
                trendPositive ? 'text-emerald-600' : 'text-rose-600',
              )}
            >
              {trend}
            </span>
          )}
          {subtext && <span className="text-slate-500 truncate">{subtext}</span>}
        </div>
      )}
    </div>
  );
}
