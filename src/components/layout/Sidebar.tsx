import {
  Award,
  BookOpen,
  CalendarClock,
  CheckSquare,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Settings,
  Swords,
  Table2,
  Target,
  Users,
  X,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { cn, formatInitials, ROLE_LABELS } from '../../lib/format';
import { getAllowedNavItems, type NavSectionKey } from '../../lib/rbac';
import { BrandMark } from '../BrandMark';

const NAV_ICONS: Record<NavSectionKey, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  students: Users,
  'pawn-batches': Table2,
  coaches: Award,
  batches: CalendarClock,
  attendance: CheckSquare,
  payments: CreditCard,
  homework: BookOpen,
  training: Swords,
  leads: Target,
  settings: Settings,
};

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

export function Sidebar({ open, onClose }: SidebarProps) {
  const { user, logout, isDemoMode } = useAuth();
  if (!user) return null;

  const navItems = getAllowedNavItems(user.role);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-black text-slate-200">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-5">
        <BrandMark dark />
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
          Academy Workspace
        </div>
        {navItems.map((item) => {
          const Icon = NAV_ICONS[item.key];
          return (
            <NavLink
              key={item.key}
              to={item.path}
              end={item.path === '/'}
              onClick={onClose}
              className={({ isActive }) =>
                cn(
                  'group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all',
                  isActive
                    ? 'bg-gradient-to-r from-gold-500/20 to-gold-500/5 text-gold-300 ring-1 ring-inset ring-gold-500/30'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={cn(
                      'h-4 w-4 shrink-0 transition-colors',
                      isActive ? 'text-gold-400' : 'text-slate-400 group-hover:text-slate-200',
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-4 space-y-3">
        {isDemoMode && (
          <div className="rounded-lg bg-gold-500/10 px-3 py-2 text-[11px] text-gold-200 ring-1 ring-inset ring-gold-500/25">
            <span className="font-semibold text-gold-400">Demo Mode</span> · Local seed data active. Add Supabase keys in Settings for live sync.
          </div>
        )}
        <div className="flex items-center gap-3 rounded-lg bg-white/5 p-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-500 text-xs font-bold text-navy-950">
            {formatInitials(user.full_name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">{user.full_name}</p>
            <p className="truncate text-[11px] text-gold-400">{ROLE_LABELS[user.role]}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            title="Sign out"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-white/10 bg-black lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:flex-col">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-navy-950/60 backdrop-blur-sm"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 z-10 w-72 max-w-[82vw] shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
